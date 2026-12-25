import { completedLines, lineNumbers } from './bingo'
import { isSelectable } from './data'
import {
  MAX_LOG,
  MAX_PROCESSED,
  MAX_ROSTER,
  activeAwards,
  activeGreen,
  activeRoster,
  contestQuota,
  participantName,
  planSettlement,
  questionAttempts,
  questionScorer,
  ranking,
  settlementWinners,
  tiebreakEligible,
  tiebreakRemaining,
  bucketIssued,
  bucketQuota,
  drawnNumbers,
  makeupRemaining,
  normalizeLabel,
  openingProgress,
  qaBucket,
  redIssued,
  redTotal,
  sceneIndex,
  timerRemaining,
  OPENING_DURATION_MS,
} from './state'
import type {
  ApplyContext,
  ApplyResult,
  Award,
  AwardBucket,
  BingoCheck,
  Command,
  EventState,
  GameKey,
  Lottery,
  LotteryCandidate,
  QuizQuestion,
  SceneId,
  Settlement,
  ZhuyinQuestion,
} from './types'

class Reject extends Error {}
const reject = (msg: string): never => {
  throw new Reject(msg)
}

/** 緊急停止中不可執行的指令（會推進遊戲或播放效果） */
const BLOCKED_WHEN_STOPPED = new Set<Command['type']>([
  'START_NOW',
  'OPENING_PLAY',
  'OPENING_RESUME',
  'OPENING_REPLAY',
  'TIMER_START',
  'TIMER_RESUME',
  'BINGO_DRAW',
  'BINGO_REVEAL',
  'BINGO_TIE_LOTTERY',
  'MAKEUP_LOTTERY',
  'TIEBREAK_LOTTERY',
  'GRAND_CELEBRATE',
])

function gotoScene(s: EventState, scene: SceneId, now: number) {
  if (s.scene === 'S02' && (s.opening.status === 'playing' || s.opening.status === 'paused')) {
    s.opening = { ...s.opening, status: 'finished', offsetMs: OPENING_DURATION_MS }
  }
  s.scene = scene
  s.sceneEnteredAt = now
  s.transitionId += 1
  s.timer = { status: 'idle', durationMs: 0, deadline: null, remainingMs: 0, visible: false, label: '' }
  if (s.activeLotteryId) {
    const l = activeLottery(s)
    if (l && l.status !== 'drawn') s.activeLotteryId = null
  }
}

/** 本地時間當日 12:00（待機倒數基準） */
function noonOf(now: number): number {
  const d = new Date(now)
  d.setHours(12, 0, 0, 0)
  return d.getTime()
}

type QAKind = 'main' | 'warmup' | 'tiebreak' | 'makeup'
function pendingSettlement(s: EventState, game: GameKey): Settlement | undefined {
  return s.contest[game].settlements.find((x) => x.status === 'pending')
}
function qaKind(s: EventState, ctx: ApplyContext, game: GameKey, qid: string): QAKind {
  const q = findQuestion(ctx, game, qid)
  if (q?.role === 'warmup') return 'warmup'
  if (pendingSettlement(s, game)?.tiebreak?.questionIds.includes(qid)) return 'tiebreak'
  if (s.makeup.enabled) return 'makeup'
  return 'main'
}
function requireParticipant(s: EventState, id: string | null | undefined) {
  const p = s.roster.find((x) => x.participantId === id && !x.removed)
  if (!p) reject('請先從名冊選擇作答同仁')
  return p!
}
/** 搶答資格：本題尚無得分者、此人本題未答錯；決勝題只限同分者 */
function assertMayAnswer(s: EventState, ctx: ApplyContext, game: GameKey, qid: string, pid: string) {
  requireParticipant(s, pid)
  if (questionScorer(s, game, qid)) reject('本題已有得分者（每題最多一位）')
  if (questionAttempts(s, game, qid).some((a) => a.participantId === pid && a.result === 'wrong'))
    reject(`${participantName(s, pid)} 本題已答錯，不得再次搶答`)
  if (qaKind(s, ctx, game, qid) === 'tiebreak') {
    const tb = pendingSettlement(s, game)!.tiebreak!
    if (!tiebreakEligible(tb).includes(pid)) reject(`${participantName(s, pid)} 不在本次同分決勝名單`)
  }
}
function resetQuestionView(s: EventState, game: GameKey, qid: string, seconds: number) {
  const qa = s.qa[game]
  qa.currentId = qid
  qa.phase = 'shown'
  qa.hintLevel = 0
  qa.lockedKey = null
  qa.lockedBy = null
  qa.judged = null
  qa.judgedBy = null
  qa.judgedAt = null
  qa.wrongKeys = []
  qa.showSeq += 1
  if (!qa.history[qid]) qa.history[qid] = 'shown'
  s.timer = { status: 'idle', durationMs: seconds * 1000, deadline: null, remainingMs: seconds * 1000, visible: true, label: qid }
}
const GAME_NAME: Record<GameKey, string> = { zhuyin: '注音積分戰', quiz: '知識搶答王' }

/** 純函式：套用一筆指令。不修改輸入 state。 */
export function applyCommand(state: EventState, cmd: Command, ctx: ApplyContext): ApplyResult {
  if (!cmd.id) return { ok: false, error: '指令缺少 id' }
  if (state.processed.includes(cmd.id)) return { ok: true, state, duplicate: true }
  if (state.emergency.stopped && BLOCKED_WHEN_STOPPED.has(cmd.type))
    return { ok: false, error: '緊急停止中：請先按「恢復」' }
  const s: EventState = structuredClone(state)
  let summary = ''
  try {
    summary = handle(s, cmd, ctx) ?? cmd.type
  } catch (e) {
    if (e instanceof Reject) return { ok: false, error: e.message }
    throw e
  }
  s.revision += 1
  s.updatedAt = ctx.now
  s.processed.push(cmd.id)
  if (s.processed.length > MAX_PROCESSED) s.processed.splice(0, s.processed.length - MAX_PROCESSED)
  s.log.push({ rev: s.revision, at: ctx.now, type: cmd.type, summary })
  if (s.log.length > MAX_LOG) s.log.splice(0, s.log.length - MAX_LOG)
  return { ok: true, state: s }
}

function findZhuyin(ctx: ApplyContext, id: string): ZhuyinQuestion | undefined {
  return ctx.data.bank.zhuyin.find((q) => q.id === id)
}
function findQuiz(ctx: ApplyContext, id: string): QuizQuestion | undefined {
  return ctx.data.bank.quiz.find((q) => q.id === id)
}
function findQuestion(ctx: ApplyContext, game: GameKey, id: string) {
  return game === 'zhuyin' ? findZhuyin(ctx, id) : findQuiz(ctx, id)
}

function requireRedCapacity(s: EventState, ctx: ApplyContext, bucket: AwardBucket, count = 1) {
  if (redIssued(s) + count > redTotal(ctx.data)) reject(`紅袋已達全場上限 ${redTotal(ctx.data)} 份`)
  if (bucket === 'MAKEUP') {
    if (!s.makeup.enabled) reject('尚未開啟加碼補發模式')
    if (count > makeupRemaining(s, ctx.data)) reject('加碼份數不足')
  } else if (bucketIssued(s, bucket) + count > bucketQuota(ctx.data, bucket)) {
    reject(`${bucket} 本關配額 ${bucketQuota(ctx.data, bucket)} 份已發完；如需補發請開啟加碼模式`)
  }
}

function pushAward(s: EventState, ctx: ApplyContext, a: Omit<Award, 'awardId' | 'kind' | 'status' | 'createdAt' | 'revokedAt' | 'revokeReason'>): Award {
  const award: Award = {
    awardId: ctx.newId('AW'),
    kind: 'red',
    status: 'issued',
    createdAt: ctx.now,
    revokedAt: null,
    revokeReason: null,
    ...a,
  }
  s.awards.push(award)
  return award
}

// ---------- Bingo 輔助 ----------
function card(ctx: ApplyContext, cardId: string) {
  return ctx.data.cardSet.cards.find((c) => c.cardId === cardId)
}
function bingoWinners(s: EventState): Award[] {
  return activeAwards(s).filter((a) => a.refType === 'card')
}
function bingoSlots(s: EventState, ctx: ApplyContext): number {
  return Math.max(0, ctx.data.config.bingo.maxUniqueWinners - bingoWinners(s).length)
}
/** 確認某張卡在目前已公布號碼下仍成立，且持卡人與卡號都尚未得過 Bingo 獎 */
function assertCheckAwardable(s: EventState, ctx: ApplyContext, check: BingoCheck) {
  if (check.status !== 'valid') reject(`卡 ${check.cardId} 的核對狀態不是「有效」`)
  const c = card(ctx, check.cardId) ?? reject(`找不到卡 ${check.cardId}`)
  if (completedLines(c!, drawnNumbers(s)).length === 0) reject(`卡 ${check.cardId} 以目前已公布號碼不成立`)
  const winners = bingoWinners(s)
  if (winners.some((a) => a.refId === check.cardId)) reject(`卡 ${check.cardId} 已得過 Bingo 獎`)
  if (winners.some((a) => normalizeLabel(a.playerLabel) === normalizeLabel(check.playerLabel)))
    reject(`「${check.playerLabel}」已得過 Bingo 獎（同一人不得換卡重複得獎）`)
}
/** 與目前同一輪（同一個已抽數）仍有效、未得獎的候選 */
function sameRoundCandidates(s: EventState): BingoCheck[] {
  const n = s.bingo.drawn.length
  return s.bingo.checks.filter((c) => c.status === 'valid' && c.drawCount === n)
}

/** 從 candidates 中不重複抽 slots 位（Fisher–Yates 部分洗牌，安全亂數） */
function fairPick<T>(items: T[], slots: number, randomInt: (n: number) => number): T[] {
  const arr = items.slice()
  for (let i = 0; i < slots; i++) {
    const j = i + randomInt(arr.length - i)
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr.slice(0, slots)
}

function activeLottery(s: EventState): Lottery | undefined {
  return s.lotteries.find((l) => l.lotteryId === s.activeLotteryId)
}

function handle(s: EventState, cmd: Command, ctx: ApplyContext): string | void {
  const now = ctx.now
  switch (cmd.type) {
    // ===== 場景與全域 =====
    case 'SCENE_GOTO': {
      if (sceneIndex(cmd.scene) < 0) reject('未知場景')
      if (s.scene === cmd.scene) return `停留 ${cmd.scene}`
      gotoScene(s, cmd.scene, now)
      return `切換到 ${cmd.scene}`
    }
    case 'EMERGENCY_STOP': {
      s.emergency = { stopped: true, at: now }
      if (s.timer.status === 'running') {
        s.timer = { ...s.timer, status: 'paused', remainingMs: timerRemaining(s.timer, now), deadline: null }
      }
      if (s.opening.status === 'playing') {
        s.opening = { ...s.opening, status: 'paused', offsetMs: openingProgress(s.opening, now), startedAt: null }
      }
      s.bingo.paused = true
      s.bingo.pauseReason = 'emergency'
      return '緊急停止'
    }
    case 'EMERGENCY_RESUME':
      s.emergency = { stopped: false, at: null }
      return '解除緊急停止（計時、開場、抽號需由主持人個別恢復）'
    case 'AUDIO_SET': {
      if (cmd.muted !== undefined) s.audio.muted = cmd.muted
      if (cmd.master !== undefined) s.audio.master = Math.min(1, Math.max(0, cmd.master))
      if (cmd.bgm !== undefined) s.audio.bgm = cmd.bgm
      return '音訊設定'
    }
    case 'AUDIO_TEST':
      s.audio.testSeq = (s.audio.testSeq ?? 0) + 1
      return '投影端測試音效'
    case 'TAKEOVER':
      if (cmd.writerEpoch <= s.writerEpoch) reject('接管序號必須遞增')
      s.writerEpoch = cmd.writerEpoch
      return `Host 接管（epoch ${cmd.writerEpoch}）`

    // ===== 待機與立即開始 =====
    case 'START_NOW': {
      // 冪等：已經在開場（播放／暫停／定格）或之後，一律不重新啟動
      if (sceneIndex(s.scene) > sceneIndex('S02')) reject('活動已開始，不需再按「立即開始活動」')
      if (s.scene === 'S02' && s.opening.status !== 'ready') return '開場已啟動（重複操作略過）'
      if (s.scene !== 'S02') gotoScene(s, 'S02', now)
      s.opening = { status: 'playing', playId: s.opening.playId + 1, startedAt: now, offsetMs: 0 }
      return '立即開始活動：播放 20 秒開場'
    }
    case 'STANDBY_DELAY': {
      if (!(Number.isInteger(cmd.ms) && cmd.ms > 0 && cmd.ms <= 60 * 60_000)) reject('延後時間不合法')
      if (s.scene !== 'S01') reject('只能在待機畫面延後')
      s.standby = { targetAt: (s.standby.targetAt ?? noonOf(now)) + cmd.ms, delayedMs: s.standby.delayedMs + cmd.ms }
      return `待機倒數延後 ${Math.round(cmd.ms / 60_000)} 分鐘`
    }
    case 'STANDBY_RESET':
      s.standby = { targetAt: null, delayedMs: 0 }
      return '待機倒數恢復為 12:00'

    // ===== 開場 =====
    case 'OPENING_PLAY':
      if (s.scene !== 'S02') reject('請先切到開場場景')
      if (s.opening.status === 'playing') return '開場已在播放'
      if (s.opening.status === 'paused') {
        s.opening = { ...s.opening, status: 'playing', startedAt: now - s.opening.offsetMs }
        return '開場繼續'
      }
      s.opening = { status: 'playing', playId: s.opening.playId + 1, startedAt: now, offsetMs: 0 }
      return '開場播放'
    case 'OPENING_PAUSE':
      if (s.opening.status !== 'playing') reject('開場未在播放')
      if (openingProgress(s.opening, now) >= OPENING_DURATION_MS) {
        s.opening = { ...s.opening, status: 'finished', offsetMs: OPENING_DURATION_MS, startedAt: null }
        return '開場已結束'
      }
      s.opening = { ...s.opening, status: 'paused', offsetMs: openingProgress(s.opening, now), startedAt: null }
      return '開場暫停'
    case 'OPENING_RESUME':
      if (s.opening.status !== 'paused') reject('開場未暫停')
      s.opening = { ...s.opening, status: 'playing', startedAt: now - s.opening.offsetMs }
      return '開場繼續'
    case 'OPENING_SKIP':
      s.opening = { ...s.opening, status: 'finished', offsetMs: OPENING_DURATION_MS, startedAt: null }
      return '開場跳到定格'
    case 'OPENING_REPLAY':
      if (s.scene !== 'S02') reject('請先切到開場場景')
      s.opening = { status: 'playing', playId: s.opening.playId + 1, startedAt: now, offsetMs: 0 }
      return '開場重播'

    // ===== 計時 =====
    case 'TIMER_SET': {
      if (!(cmd.durationMs > 0 && cmd.durationMs <= 60 * 60_000)) reject('計時長度不合法')
      s.timer = {
        status: 'idle',
        durationMs: cmd.durationMs,
        deadline: null,
        remainingMs: cmd.durationMs,
        visible: cmd.visible ?? true,
        label: cmd.label ?? s.timer.label,
      }
      return `計時設為 ${Math.round(cmd.durationMs / 1000)} 秒`
    }
    case 'TIMER_START':
      if (s.timer.durationMs <= 0) reject('尚未設定計時')
      if (s.timer.status === 'running') return '計時已在進行'
      if (s.timer.remainingMs <= 0) reject('時間已到，請重設或延長')
      s.timer = { ...s.timer, status: 'running', deadline: now + s.timer.remainingMs, visible: true }
      return '計時開始'
    case 'TIMER_PAUSE':
      if (s.timer.status !== 'running') reject('計時未在進行')
      s.timer = { ...s.timer, status: 'paused', remainingMs: timerRemaining(s.timer, now), deadline: null }
      return '計時暫停'
    case 'TIMER_RESUME':
      if (s.timer.status !== 'paused') reject('計時未暫停')
      if (s.timer.remainingMs <= 0) reject('時間已到，請重設或延長')
      s.timer = { ...s.timer, status: 'running', deadline: now + s.timer.remainingMs }
      return '計時繼續'
    case 'TIMER_EXTEND': {
      if (!(cmd.ms > 0 && cmd.ms <= 10 * 60_000)) reject('延長時間不合法')
      const rem = timerRemaining(s.timer, now) + cmd.ms
      s.timer =
        s.timer.status === 'running'
          ? { ...s.timer, deadline: now + rem, durationMs: s.timer.durationMs + cmd.ms }
          : { ...s.timer, status: s.timer.status === 'idle' ? 'idle' : 'paused', remainingMs: rem, durationMs: s.timer.durationMs + cmd.ms }
      return `計時延長 ${Math.round(cmd.ms / 1000)} 秒`
    }
    case 'TIMER_VISIBLE':
      s.timer = { ...s.timer, visible: cmd.visible }
      return cmd.visible ? '顯示計時' : '隱藏計時'

    // ===== Bingo 抽號 =====
    case 'BINGO_DRAW': {
      if (s.scene !== 'S04') reject('只能在 Bingo 場景抽號')
      if (s.bingo.pending) reject('上一球尚未揭曉')
      if (s.bingo.paused)
        reject(s.bingo.pauseReason === 'emergency' ? '緊急停止後抽號仍暫停；請按「恢復抽號」' : s.bingo.pauseReason === 'manual' ? '抽號已暫停；請按「恢復抽號」' : '抽號已暫停（核對中）；請先恢復抽號')
      if (activeLottery(s)?.status === 'drawn') reject('有尚未確認的抽籤')
      const used = new Set(drawnNumbers(s))
      const { drawMin, drawMax } = ctx.data.config.bingo
      const remaining: number[] = []
      for (let n = drawMin; n <= drawMax; n++) if (!used.has(n)) remaining.push(n)
      if (remaining.length === 0) reject('50 顆球已全部抽完')
      const number = remaining[ctx.randomInt(remaining.length)]
      const cfg = ctx.data.config.bingo
      s.bingo.pending = {
        drawId: ctx.newId('D'),
        number,
        createdAt: now,
        rollMs: s.bingo.fastMode ? 600 : Math.round(cfg.rollAnimationSeconds * 1000),
        revealMs: s.bingo.fastMode ? 300 : Math.round(cfg.revealAnimationSeconds * 1000),
      }
      return `抽出第 ${s.bingo.drawn.length + 1} 球（待揭曉）`
    }
    case 'BINGO_REVEAL': {
      if (s.bingo.drawn.some((d) => d.drawId === cmd.drawId)) return '已揭曉（重複）'
      const p = s.bingo.pending
      if (!p || p.drawId !== cmd.drawId) reject('沒有對應的待揭曉號碼')
      s.bingo.drawn.push({ drawId: p!.drawId, number: p!.number, at: now, source: 'machine' })
      s.bingo.pending = null
      return `揭曉 ${p!.number}`
    }
    case 'BINGO_MANUAL': {
      if (s.scene !== 'S04') reject('只能在 Bingo 場景登錄')
      if (s.bingo.pending) reject('有待揭曉號碼，不可手動登錄')
      const n = cmd.number
      if (!Number.isInteger(n) || n < 1 || n > 50) reject('號碼必須是 1–50 的整數')
      if (drawnNumbers(s).includes(n)) reject(`${n} 已經抽過`)
      s.bingo.drawn.push({ drawId: ctx.newId('M'), number: n, at: now, source: 'manual' })
      return `手動登錄備用叫號 ${n}`
    }
    case 'BINGO_UNDO_LAST': {
      if (!cmd.confirmCorrected) reject('需確認現場已更正')
      if (s.bingo.pending) reject('有待揭曉號碼，不可撤銷')
      const last = s.bingo.drawn[s.bingo.drawn.length - 1] ?? reject('尚未抽號')
      const n = last!.number
      if (bingoWinners(s).some((a) => a.meta.lineNumbers?.some((line) => line.includes(n))))
        reject(`${n} 是已確認 Bingo 得獎線的一部分，不可撤銷；請先處理相關獎項`)
      if (s.bingo.checks.some((c) => c.status === 'valid' && c.lineNumbers.some((line) => line.includes(n))))
        reject(`${n} 是待處理有效核對的一部分；請先處理該核對`)
      if (activeLottery(s)?.status === 'drawn') reject('有尚未確認的抽籤')
      s.bingo.drawn.pop()
      s.bingo.undone.push(last!)
      return `撤銷最後一球 ${n}`
    }
    case 'BINGO_FAST':
      s.bingo.fastMode = cmd.on
      return cmd.on ? '快速抽號模式開' : '快速抽號模式關'
    case 'BINGO_PAUSE':
      s.bingo.paused = cmd.on
      s.bingo.pauseReason = cmd.on ? 'manual' : undefined
      return cmd.on ? '暫停抽號' : '恢復抽號'
    case 'BINGO_CHECK': {
      const c = card(ctx, cmd.cardId) ?? reject(`找不到卡號 ${cmd.cardId}`)
      const label = cmd.playerLabel.trim()
      if (!label) reject('請輸入持卡人顯示名稱')
      const published = drawnNumbers(s)
      const lines = completedLines(c!, published)
      let status: BingoCheck['status'] = lines.length > 0 ? 'valid' : 'invalid'
      let reason: string | null = lines.length > 0 ? null : '尚未有任何一條線五格全中'
      const winners = bingoWinners(s)
      if (status === 'valid' && winners.some((a) => a.refId === c!.cardId)) {
        status = 'invalid'
        reason = '此卡已得過 Bingo 獎'
      } else if (status === 'valid' && winners.some((a) => normalizeLabel(a.playerLabel) === normalizeLabel(label))) {
        status = 'invalid'
        reason = '此人已得過 Bingo 獎（不得換卡重複得獎）'
      } else if (status === 'valid' && sameRoundCandidates(s).some((x) => x.cardId === c!.cardId)) {
        status = 'invalid'
        reason = '此卡本輪已核對過'
      } else if (status === 'valid' && sameRoundCandidates(s).some((x) => normalizeLabel(x.playerLabel) === normalizeLabel(label))) {
        status = 'invalid'
        reason = '此人本輪已有另一張有效卡'
      }
      s.bingo.checks.push({
        checkId: ctx.newId('CK'),
        cardId: c!.cardId,
        playerLabel: label,
        drawCount: published.length,
        lines,
        lineNumbers: lines.map((l) => lineNumbers(c!, l)),
        status,
        reason,
        at: now,
      })
      s.bingo.paused = true
      s.bingo.pauseReason = 'check'
      return `核對卡 ${c!.cardId}（${label}）：${status === 'valid' ? '有效' : '無效'}`
    }
    case 'BINGO_CHECK_DISMISS': {
      const ck = s.bingo.checks.find((c) => c.checkId === cmd.checkId) ?? reject('找不到核對紀錄')
      if (ck!.status === 'awarded') reject('已發獎的核對不可移除；請撤銷獎項')
      if (activeLottery(s)?.status === 'drawn' && activeLottery(s)!.candidates.some((c) => c.checkId === ck!.checkId))
        reject('此核對在待確認的抽籤中')
      ck!.status = 'dismissed'
      return `移除核對 ${ck!.cardId}`
    }
    case 'BINGO_AWARD': {
      const ck = s.bingo.checks.find((c) => c.checkId === cmd.checkId) ?? reject('找不到核對紀錄')
      if (activeLottery(s)?.status === 'drawn') reject('有尚未確認的抽籤')
      assertCheckAwardable(s, ctx, ck!)
      const slots = bingoSlots(s, ctx)
      if (slots <= 0) reject('Bingo 3 位得主已滿')
      const round = sameRoundCandidates(s)
      if (round.length > slots && round.some((c) => c.checkId === ck!.checkId))
        reject(`同輪有效 ${round.length} 人超過剩餘名額 ${slots}，請使用公平抽籤`)
      requireRedCapacity(s, ctx, 'S04')
      const c = card(ctx, ck!.cardId)!
      const lines = completedLines(c, drawnNumbers(s))
      pushAward(s, ctx, {
        bucket: 'S04',
        refType: 'card',
        refId: ck!.cardId,
        playerLabel: ck!.playerLabel,
        meta: { checkId: ck!.checkId, lineNumbers: lines.map((l) => lineNumbers(c, l)) },
      })
      ck!.status = 'awarded'
      return `Bingo 得主：卡 ${ck!.cardId} ${ck!.playerLabel}`
    }
    case 'BINGO_TIE_LOTTERY': {
      if (activeLottery(s)?.status === 'drawn') reject('已有尚未確認的抽籤')
      const ids = [...new Set(cmd.checkIds)]
      const checks = ids.map((id) => s.bingo.checks.find((c) => c.checkId === id) ?? reject('找不到核對紀錄'))
      checks.forEach((c) => assertCheckAwardable(s, ctx, c!))
      const cardIds = new Set(checks.map((c) => c!.cardId))
      const labels = new Set(checks.map((c) => normalizeLabel(c!.playerLabel)))
      if (cardIds.size !== checks.length || labels.size !== checks.length) reject('候選人或卡號重複')
      const slots = bingoSlots(s, ctx)
      if (slots <= 0) reject('Bingo 名額已滿')
      if (checks.length <= slots) reject(`候選 ${checks.length} 人未超過剩餘名額 ${slots}，可直接登記，不需抽籤`)
      requireRedCapacity(s, ctx, 'S04', slots)
      const candidates: LotteryCandidate[] = checks.map((c) => ({
        key: c!.checkId,
        label: c!.playerLabel,
        cardId: c!.cardId,
        checkId: c!.checkId,
      }))
      const winners = fairPick(candidates, slots, ctx.randomInt).map((c) => c.key)
      const lot: Lottery = {
        lotteryId: ctx.newId('LT'),
        purpose: 'bingo-tie',
        candidates,
        slots,
        winners,
        status: 'drawn',
        createdAt: now,
        resolvedAt: null,
        visible: true,
      }
      s.lotteries.push(lot)
      s.activeLotteryId = lot.lotteryId
      s.bingo.paused = true
      s.bingo.pauseReason = 'check'
      return `Bingo 公平抽籤：${candidates.length} 取 ${slots}`
    }
    case 'MAKEUP_SET':
      s.makeup.enabled = cmd.enabled
      return cmd.enabled ? '開啟加碼補發模式' : '關閉加碼補發模式'
    case 'MAKEUP_LOTTERY': {
      if (!s.makeup.enabled) reject('尚未開啟加碼補發模式')
      if (activeLottery(s)?.status === 'drawn') reject('已有尚未確認的抽籤')
      const labels = cmd.labels.map((l) => l.trim()).filter(Boolean)
      if (new Set(labels.map(normalizeLabel)).size !== labels.length) reject('候選名單有重複名稱')
      if (!(Number.isInteger(cmd.slots) && cmd.slots >= 1)) reject('名額必須至少 1')
      if (labels.length < cmd.slots) reject('候選人數少於名額')
      requireRedCapacity(s, ctx, 'MAKEUP', cmd.slots)
      const candidates = labels.map((label, i) => ({ key: `C${i + 1}`, label }))
      const winners = fairPick(candidates, cmd.slots, ctx.randomInt).map((c) => c.key)
      const lot: Lottery = {
        lotteryId: ctx.newId('LT'),
        purpose: 'makeup',
        candidates,
        slots: cmd.slots,
        winners,
        status: 'drawn',
        createdAt: now,
        resolvedAt: null,
        visible: true,
      }
      s.lotteries.push(lot)
      s.activeLotteryId = lot.lotteryId
      return `加碼公平抽籤：${candidates.length} 取 ${cmd.slots}`
    }
    case 'LOTTERY_CONFIRM': {
      const lot = s.lotteries.find((l) => l.lotteryId === cmd.lotteryId) ?? reject('找不到抽籤')
      if (lot!.status === 'confirmed') return '抽籤已確認（重複）'
      if (lot!.status !== 'drawn') reject('抽籤已取消')
      const winners = lot!.candidates.filter((c) => lot!.winners.includes(c.key))
      if (lot!.purpose === 'contest-tie') {
        const game = lot!.game ?? reject('抽籤缺少關卡')
        const st = pendingSettlement(s, game!)
        const tb = st?.tiebreak
        if (!tb || tb.lotteryId !== lot!.lotteryId) reject('對應的同分決勝已不存在')
        if (winners.length > tiebreakRemaining(tb!)) reject('抽出人數超過剩餘名額')
        tb!.winners.push(...winners.map((w) => w.key))
        if (tiebreakRemaining(tb!) <= 0) tb!.status = 'resolved'
      } else if (lot!.purpose === 'bingo-tie') {
        requireRedCapacity(s, ctx, 'S04', winners.length)
        for (const w of winners) {
          const ck = s.bingo.checks.find((c) => c.checkId === w.checkId)!
          assertCheckAwardable(s, ctx, ck)
          const c = card(ctx, ck.cardId)!
          const lines = completedLines(c, drawnNumbers(s))
          pushAward(s, ctx, {
            bucket: 'S04',
            refType: 'card',
            refId: ck.cardId,
            playerLabel: ck.playerLabel,
            meta: { checkId: ck.checkId, lineNumbers: lines.map((l) => lineNumbers(c, l)), lotteryId: lot!.lotteryId },
          })
          ck.status = 'awarded'
        }
      } else {
        requireRedCapacity(s, ctx, 'MAKEUP', winners.length)
        for (const w of winners)
          pushAward(s, ctx, {
            bucket: 'MAKEUP',
            refType: 'lottery',
            refId: lot!.lotteryId,
            playerLabel: w.label,
            meta: { lotteryId: lot!.lotteryId },
          })
      }
      lot!.status = 'confirmed'
      lot!.resolvedAt = now
      return `確認抽籤得主：${winners.map((w) => w.label).join('、')}`
    }
    case 'LOTTERY_CANCEL': {
      const lot = s.lotteries.find((l) => l.lotteryId === cmd.lotteryId) ?? reject('找不到抽籤')
      if (lot!.status !== 'drawn') reject('只能取消尚未確認的抽籤')
      lot!.status = 'cancelled'
      lot!.resolvedAt = now
      lot!.visible = false
      if (s.activeLotteryId === lot!.lotteryId) s.activeLotteryId = null
      for (const g of ['zhuyin', 'quiz'] as const) {
        const tb = pendingSettlement(s, g)?.tiebreak
        if (tb?.lotteryId === lot!.lotteryId) tb.lotteryId = null
      }
      return `取消抽籤 ${lot!.lotteryId}（紀錄保留）`
    }
    case 'LOTTERY_VISIBLE': {
      const lot = s.lotteries.find((l) => l.lotteryId === cmd.lotteryId) ?? reject('找不到抽籤')
      lot!.visible = cmd.visible
      if (!cmd.visible && lot!.status !== 'drawn' && s.activeLotteryId === lot!.lotteryId) s.activeLotteryId = null
      return cmd.visible ? '顯示抽籤畫面' : '關閉抽籤畫面'
    }

    // ===== 注音 / 搶答 =====
    case 'QA_SELECT': {
      const q = findQuestion(ctx, cmd.game, cmd.questionId) ?? reject('找不到題目')
      if (!isSelectable(q!)) reject('此題標記為需確認（needsReview），不可出題')
      const pend = pendingSettlement(s, cmd.game)
      if (pend && !pend.tiebreak?.questionIds.includes(q!.id) && q!.role !== 'warmup')
        reject('結算中：請用「決勝題」出題，或先取消結算')
      resetQuestionView(s, cmd.game, q!.id, q!.durationSeconds)
      return `出題 ${q!.id}（${q!.category}）`
    }
    case 'QA_HINT': {
      const qa = s.qa[cmd.game]
      if (!qa.currentId) reject('尚未出題')
      qa.hintLevel = cmd.level
      return `提示層級 ${cmd.level}`
    }
    case 'QA_LOCK': {
      const qa = s.qa[cmd.game]
      if (!qa.currentId) reject('尚未出題')
      if (cmd.game !== 'quiz') reject('注音題沒有選項')
      const q = findQuiz(ctx, qa.currentId!)!
      if (q.type === 'open') reject('開放題沒有選項')
      if (cmd.key !== null) {
        const valid = q.type === 'boolean' ? ['T', 'F'] : (q.options ?? []).map((o) => o.key)
        if (!valid.includes(cmd.key)) reject('選項不存在')
      }
      if (cmd.key !== null && cmd.participantId) assertMayAnswer(s, ctx, cmd.game, qa.currentId!, cmd.participantId)
      qa.lockedKey = cmd.key
      qa.lockedBy = cmd.key !== null ? (cmd.participantId ?? null) : null
      qa.judged = null
      qa.judgedBy = null
      qa.judgedAt = null
      return cmd.key ? `鎖定 ${cmd.key}${cmd.participantId ? `（${participantName(s, cmd.participantId)}）` : ''}` : '解除鎖定'
    }
    case 'QA_JUDGE': {
      const qa = s.qa[cmd.game]
      if (!qa.currentId) reject('尚未出題')
      const qid = qa.currentId!
      const q = findQuestion(ctx, cmd.game, qid)!
      const kind = qaKind(s, ctx, cmd.game, qid)
      const pid = cmd.participantId ?? null
      if (!pid && (kind === 'main' || kind === 'tiebreak')) reject('請先選擇作答同仁')
      if (kind === 'main' && s.contest[cmd.game].status !== 'open') reject(`${GAME_NAME[cmd.game]}已結算或結算中，不能再計分`)
      let summary = cmd.correct ? '判定答對' : '判定答錯（其他人可繼續）'
      if (pid) {
        assertMayAnswer(s, ctx, cmd.game, qid, pid)
        const points = kind === 'main' && cmd.correct ? q.points : 0
        s.attempts.push({
          attemptId: ctx.newId('AT'),
          game: cmd.game,
          questionId: qid,
          participantId: pid,
          result: cmd.correct ? 'correct' : 'wrong',
          points,
          kind,
          tiebreakId: kind === 'tiebreak' ? pendingSettlement(s, cmd.game)!.tiebreak!.tiebreakId : null,
          at: now,
          voided: false,
          voidedAt: null,
          voidReason: null,
        })
        const name = participantName(s, pid)
        if (cmd.correct && kind === 'main') qa.history[qid] = 'scored'
        if (cmd.correct && kind === 'tiebreak') {
          const tb = pendingSettlement(s, cmd.game)!.tiebreak!
          tb.winners.push(pid)
          if (tiebreakRemaining(tb) <= 0) tb.status = 'resolved'
        }
        summary = cmd.correct
          ? `${name} 答對 ${qid}${kind === 'main' ? ` +${points} 分` : kind === 'tiebreak' ? '（決勝取得名額）' : kind === 'warmup' ? '（暖身不計分）' : ''}`
          : `${name} 答錯 ${qid}（本題不得再搶）`
      }
      qa.judged = cmd.correct ? 'correct' : 'wrong'
      qa.judgeSeq += 1
      qa.judgedBy = pid
      qa.judgedAt = now
      if (!cmd.correct && qa.lockedKey && !qa.wrongKeys.includes(qa.lockedKey)) qa.wrongKeys.push(qa.lockedKey)
      if (cmd.correct && s.timer.status === 'running')
        s.timer = { ...s.timer, status: 'paused', remainingMs: timerRemaining(s.timer, now), deadline: null }
      return summary
    }
    case 'QA_REVEAL': {
      const qa = s.qa[cmd.game]
      if (!qa.currentId) reject('尚未出題')
      qa.phase = 'revealed'
      if (s.timer.status === 'running')
        s.timer = { ...s.timer, status: 'paused', remainingMs: timerRemaining(s.timer, now), deadline: null }
      return `揭曉 ${qa.currentId}`
    }
    case 'QA_AWARD': {
      const qa = s.qa[cmd.game]
      const qid = qa.currentId ?? reject('尚未出題')
      const q = findQuestion(ctx, cmd.game, qid!)!
      if (!s.makeup.enabled) reject('注音與搶答改為積分結算發獎；單題登記紅袋只用於加碼補發')
      if (q.role === 'warmup') reject('暖身題不發獎')
      if (!isSelectable(q)) reject('需確認題不可發獎')
      if (cmd.participantId) requireParticipant(s, cmd.participantId)
      const label = (cmd.participantId ? participantName(s, cmd.participantId) : cmd.playerLabel).trim()
      if (!label) reject('請輸入得主顯示名稱')
      if (activeAwards(s).some((a) => a.refType === 'question' && a.refId === qid))
        reject(`${qid} 已發過紅袋（每題最多一份）`)
      if (qa.history[qid!] === 'skipped') reject('此題已跳過')
      const bucket: AwardBucket = s.makeup.enabled ? 'MAKEUP' : qaBucket(cmd.game)
      requireRedCapacity(s, ctx, bucket)
      pushAward(s, ctx, { bucket, refType: 'question', refId: qid!, playerLabel: label, meta: { game: cmd.game, participantId: cmd.participantId } })
      qa.history[qid!] = 'awarded'
      return `${qid} 得主 ${label}${bucket === 'MAKEUP' ? '（加碼）' : ''}`
    }
    case 'QA_SKIP': {
      const qa = s.qa[cmd.game]
      const qid = qa.currentId ?? reject('尚未出題')
      if (qa.history[qid!] === 'awarded') reject('已發獎的題目不可標記跳過')
      if (questionScorer(s, cmd.game, qid!)) reject('本題已有得分者；如為誤登請先更正得分')
      qa.history[qid!] = 'skipped'
      qa.currentId = null
      qa.phase = 'idle'
      s.timer = { ...s.timer, status: 'idle', deadline: null, visible: false }
      return `跳過 ${qid}`
    }
    case 'QA_CLEAR': {
      const qa = s.qa[cmd.game]
      qa.currentId = null
      qa.phase = 'idle'
      qa.lockedKey = null
      qa.lockedBy = null
      qa.judged = null
      qa.judgedBy = null
      qa.judgedAt = null
      qa.wrongKeys = []
      s.timer = { ...s.timer, status: 'idle', deadline: null, visible: false }
      return '清除題目畫面'
    }

    // ===== 名冊 =====
    case 'ROSTER_ADD': {
      const name = cmd.name.trim().replace(/\s+/g, ' ')
      if (!name) reject('請輸入姓名或暱稱')
      if ([...name].length > 12) reject('名稱最多 12 個字')
      const act = activeRoster(s)
      if (act.length >= MAX_ROSTER) reject(`名冊最多 ${MAX_ROSTER} 位`)
      if (act.some((p) => normalizeLabel(p.name) === normalizeLabel(name))) reject(`名冊已有「${name}」`)
      s.roster.push({ participantId: ctx.newId('P'), name, createdAt: now, removed: false })
      return `名冊新增 ${name}`
    }
    case 'ROSTER_RENAME': {
      const p = requireParticipant(s, cmd.participantId)
      const name = cmd.name.trim().replace(/\s+/g, ' ')
      if (!name) reject('名稱不可空白')
      if ([...name].length > 12) reject('名稱最多 12 個字')
      if (activeRoster(s).some((x) => x.participantId !== p.participantId && normalizeLabel(x.name) === normalizeLabel(name)))
        reject(`名冊已有「${name}」`)
      const old = p.name
      p.name = name
      return `名冊更名 ${old} → ${name}`
    }
    case 'ROSTER_REMOVE': {
      const p = requireParticipant(s, cmd.participantId)
      if (s.attempts.some((a) => a.participantId === p.participantId)) reject(`${p.name} 已有作答紀錄，不可刪除（可更名）`)
      if (s.awards.some((a) => a.meta.participantId === p.participantId)) reject(`${p.name} 已有獎項紀錄，不可刪除`)
      p.removed = true
      return `名冊移除 ${p.name}`
    }

    // ===== 積分更正 =====
    case 'ATTEMPT_VOID': {
      const a = s.attempts.find((x) => x.attemptId === cmd.attemptId) ?? reject('找不到作答紀錄')
      if (a!.voided) reject('此紀錄已更正過')
      const reason = cmd.reason.trim()
      if (!reason) reject('請填寫更正原因')
      if (a!.kind === 'main' && s.contest[a!.game].status !== 'open') reject('已進入結算；請先取消結算再更正主賽得分')
      if (a!.kind === 'tiebreak') {
        const st = pendingSettlement(s, a!.game)
        if (!st || st.tiebreak?.tiebreakId !== a!.tiebreakId) reject('此決勝已確認或取消，不可更正')
        if (a!.result === 'correct') {
          const tb = st!.tiebreak!
          tb.winners = tb.winners.filter((w) => w !== a!.participantId)
          tb.status = 'open'
        }
      }
      a!.voided = true
      a!.voidedAt = now
      a!.voidReason = reason
      const qa = s.qa[a!.game]
      if (a!.result === 'correct' && qa.history[a!.questionId] === 'scored') qa.history[a!.questionId] = 'shown'
      return `更正 ${participantName(s, a!.participantId)} 在 ${a!.questionId} 的${a!.result === 'correct' ? '答對' : '答錯'}紀錄：${reason}`
    }

    // ===== 積分競賽：出題順序、排行榜、結算、決勝 =====
    case 'CONTEST_PLAN': {
      const c = s.contest[cmd.game]
      if (c.status !== 'open') reject('結算後不可調整出題順序')
      const ids = cmd.plan
      if (ids.length < 1 || ids.length > 18) reject('出題數量需介於 1–18 題')
      if (new Set(ids).size !== ids.length) reject('出題順序有重複題目')
      for (const id of ids) {
        const q = findQuestion(ctx, cmd.game, id) ?? reject(`找不到題目 ${id}`)
        if (q!.role === 'warmup') reject('暖身題不可列入正式出題')
        if (!isSelectable(q!)) reject(`${id} 不可出題`)
      }
      c.plan = ids.slice()
      return `${GAME_NAME[cmd.game]}出題順序更新（${ids.length} 題）`
    }
    case 'BOARD_SHOW': {
      const b = s.contest[cmd.game].board
      b.visible = cmd.visible
      if (cmd.final !== undefined) b.final = cmd.final
      if (cmd.visible) b.seq += 1
      return cmd.visible ? `顯示${GAME_NAME[cmd.game]}排行榜` : '關閉排行榜'
    }
    case 'CONTEST_SETTLE': {
      const c = s.contest[cmd.game]
      if (c.status === 'settled') return `${GAME_NAME[cmd.game]}已結算（重複操作略過）`
      if (c.status === 'settling') return `${GAME_NAME[cmd.game]}結算中（重複操作略過）`
      const rows = ranking(s, cmd.game)
      const quota = contestQuota(ctx.data, cmd.game)
      const plan = planSettlement(rows, quota)
      const st: Settlement = {
        settlementId: ctx.newId('ST'),
        at: now,
        quota,
        ranking: rows.map((r) => ({ participantId: r.participantId, name: r.name, points: r.points, rank: r.rank })),
        secured: plan.secured,
        tiebreak: plan.tie
          ? { tiebreakId: ctx.newId('TB'), candidates: plan.tie.candidates, slots: plan.tie.slots, winners: [], questionIds: [], lotteryId: null, status: 'open' }
          : null,
        status: 'pending',
        confirmedAt: null,
      }
      c.settlements.push(st)
      c.status = 'settling'
      c.board = { visible: true, seq: c.board.seq + 1, final: true }
      if (s.timer.status === 'running') s.timer = { ...s.timer, status: 'paused', remainingMs: timerRemaining(s.timer, now), deadline: null }
      return `結算${GAME_NAME[cmd.game]}：直接得獎 ${plan.secured.length} 位${plan.tie ? `，同分 ${plan.tie.candidates.length} 人爭 ${plan.tie.slots} 名額` : ''}`
    }
    case 'CONTEST_REOPEN': {
      const c = s.contest[cmd.game]
      const st = pendingSettlement(s, cmd.game) ?? reject('沒有可取消的結算（已確認的結算請用獎項撤銷）')
      if (st!.tiebreak?.lotteryId && s.lotteries.find((l) => l.lotteryId === st!.tiebreak!.lotteryId)?.status === 'drawn')
        reject('有尚未確認的決勝抽籤，請先確認或取消')
      st!.status = 'cancelled'
      c.status = 'open'
      c.board = { ...c.board, final: false }
      return `取消${GAME_NAME[cmd.game]}結算，恢復計分（紀錄保留）`
    }
    case 'TIEBREAK_QUESTION': {
      const st = pendingSettlement(s, cmd.game) ?? reject('目前沒有待處理的結算')
      const tb = st!.tiebreak ?? reject('本次結算沒有同分決勝')
      if (tiebreakRemaining(tb!) <= 0) reject('同分決勝名額已決定')
      if (activeLottery(s)?.status === 'drawn') reject('有尚未確認的抽籤')
      const q = findQuestion(ctx, cmd.game, cmd.questionId) ?? reject('找不到題目')
      if (q!.role === 'warmup') reject('暖身題不可作為決勝題')
      if (!isSelectable(q!)) reject('此題不可出題')
      if (s.qa[cmd.game].history[q!.id]) reject(`${q!.id} 已出過，請選擇未使用的備用題`)
      if (s.contest[cmd.game].plan.includes(q!.id)) reject(`${q!.id} 在正式出題順序中，請選擇未使用的備用題`)
      tb!.questionIds.push(q!.id)
      resetQuestionView(s, cmd.game, q!.id, q!.durationSeconds)
      // Gate 3：開始決勝出題時收起排行榜，避免遮住題目（主持人可再開啟）
      s.contest[cmd.game].board.visible = false
      return `同分決勝題 ${q!.id}（${tiebreakEligible(tb!).map((p) => participantName(s, p)).join('、')} 爭 ${tiebreakRemaining(tb!)} 名額）`
    }
    case 'TIEBREAK_LOTTERY': {
      const st = pendingSettlement(s, cmd.game) ?? reject('目前沒有待處理的結算')
      const tb = st!.tiebreak ?? reject('本次結算沒有同分決勝')
      const slots = tiebreakRemaining(tb!)
      if (slots <= 0) reject('同分決勝名額已決定')
      if (activeLottery(s)?.status === 'drawn') reject('已有尚未確認的抽籤')
      const eligible = tiebreakEligible(tb!)
      if (eligible.length <= slots) reject('候選人數未超過名額，不需抽籤')
      const candidates: LotteryCandidate[] = eligible.map((pid) => ({ key: pid, label: participantName(s, pid), participantId: pid }))
      const winners = fairPick(candidates, slots, ctx.randomInt).map((c) => c.key)
      const lot: Lottery = {
        lotteryId: ctx.newId('LT'),
        purpose: 'contest-tie',
        game: cmd.game,
        candidates,
        slots,
        winners,
        status: 'drawn',
        createdAt: now,
        resolvedAt: null,
        visible: true,
      }
      s.lotteries.push(lot)
      s.activeLotteryId = lot.lotteryId
      tb!.lotteryId = lot.lotteryId
      return `${GAME_NAME[cmd.game]}同分公平抽籤：${candidates.length} 取 ${slots}`
    }
    case 'CONTEST_CONFIRM': {
      const c = s.contest[cmd.game]
      const st = c.settlements.find((x) => x.settlementId === cmd.settlementId) ?? reject('找不到結算紀錄')
      if (st!.status === 'confirmed') return '結算已確認（重複操作略過）'
      if (st!.status !== 'pending') reject('此結算已取消')
      if (st!.tiebreak && tiebreakRemaining(st!.tiebreak) > 0) reject('同分決勝尚未決定全部名額')
      if (activeLottery(s)?.status === 'drawn') reject('有尚未確認的抽籤')
      const bucket = qaBucket(cmd.game)
      const winners = settlementWinners(st!)
      if (new Set(winners).size !== winners.length) reject('得主重複')
      if (winners.length > st!.quota) reject('得主超過本關名額')
      if (activeAwards(s).some((a) => a.refType === 'contest' && a.meta.game === cmd.game)) reject('本關已登記過積分獎項')
      if (winners.length) requireRedCapacity(s, ctx, bucket, winners.length)
      for (const pid of winners) {
        const row = st!.ranking.find((r) => r.participantId === pid)!
        pushAward(s, ctx, {
          bucket,
          refType: 'contest',
          refId: `${st!.settlementId}:${pid}`,
          playerLabel: participantName(s, pid),
          meta: { game: cmd.game, participantId: pid, settlementId: st!.settlementId, rank: row.rank, points: row.points, viaTiebreak: !st!.secured.includes(pid) },
        })
      }
      st!.status = 'confirmed'
      st!.confirmedAt = now
      c.status = 'settled'
      // 正式發獎後顯示最終排行榜（得主揭曉），即使決勝期間已收起
      c.board = { visible: true, seq: c.board.seq + 1, final: true }
      return `${GAME_NAME[cmd.game]}發獎：${winners.map((p) => participantName(s, p)).join('、') || '無得分者'}（${winners.length} 份）`
    }

    // ===== 獎項修正 =====
    case 'AWARD_REVOKE': {
      const a = s.awards.find((x) => x.awardId === cmd.awardId) ?? reject('找不到獎項')
      if (a!.status !== 'issued') reject('獎項已撤銷')
      if (!['notDelivered', 'returned'].includes(cmd.reason)) reject('需確認實物未交付或已取回')
      if (s.grand.awardId === a!.awardId) reject('此紅袋已登記為千元大獎；請先清除大獎登記')
      a!.status = 'revoked'
      a!.revokedAt = now
      a!.revokeReason = cmd.reason
      if (a!.refType === 'card' && a!.meta.checkId) {
        const ck = s.bingo.checks.find((c) => c.checkId === a!.meta.checkId)
        if (ck) ck.status = 'dismissed'
      }
      if (a!.refType === 'question' && a!.meta.game) s.qa[a!.meta.game].history[a!.refId] = 'shown'
      // 積分獎撤銷：結算紀錄保留，名額回到本關可用（可由加碼補發），不重新計算排名
      return `撤銷獎項 ${a!.playerLabel}（${cmd.reason === 'returned' ? '實物已取回' : '實物未交付'}）`
    }
    case 'AWARD_RENAME': {
      const a = s.awards.find((x) => x.awardId === cmd.awardId) ?? reject('找不到獎項')
      const label = cmd.playerLabel.trim()
      if (!label) reject('名稱不可空白')
      if (
        a!.refType === 'card' &&
        bingoWinners(s).some((w) => w.awardId !== a!.awardId && normalizeLabel(w.playerLabel) === normalizeLabel(label))
      )
        reject('此名稱已是另一位 Bingo 得主')
      a!.playerLabel = label
      if (s.grand.awardId === a!.awardId) s.grand.displayName = label
      return `更名為 ${label}`
    }

    // ===== 綠袋 =====
    case 'GREEN_CLAIM': {
      if (sceneIndex(s.scene) < sceneIndex('S07')) reject('隱藏任務揭曉前不可登記綠袋')
      const seats = ctx.data.config.prizes.green.seatLabels
      if (!seats.includes(cmd.seat)) reject('座號不存在')
      const claims = activeGreen(s)
      if (claims.some((c) => c.seat === cmd.seat)) reject(`座號 ${cmd.seat} 已領取`)
      if (claims.length >= ctx.data.config.prizes.green.count) reject('綠袋已全數發出')
      const absent = s.green.absentSeats.includes(cmd.seat)
      if (absent && !cmd.useReserved) reject(`座號 ${cmd.seat} 標記未出席；如要用保留袋補發請確認`)
      const label = (cmd.playerLabel ?? '').trim()
      if (label && claims.some((c) => c.playerLabel && normalizeLabel(c.playerLabel) === normalizeLabel(label)))
        reject(`「${label}」已領過綠袋（每人一份）`)
      s.green.claims.push({
        claimId: ctx.newId('GR'),
        seat: cmd.seat,
        playerLabel: label,
        usedReserved: !!cmd.useReserved && absent,
        status: 'claimed',
        at: now,
      })
      return `綠袋 ${cmd.seat} 已領${label ? `（${label}）` : ''}`
    }
    case 'GREEN_REVOKE': {
      const c = s.green.claims.find((x) => x.claimId === cmd.claimId) ?? reject('找不到綠袋紀錄')
      if (c!.status !== 'claimed') reject('已撤銷')
      c!.status = 'revoked'
      return `撤銷綠袋 ${c!.seat}`
    }
    case 'GREEN_ABSENT': {
      if (!ctx.data.config.prizes.green.seatLabels.includes(cmd.seat)) reject('座號不存在')
      if (cmd.absent && activeGreen(s).some((c) => c.seat === cmd.seat)) reject('此座號已領取')
      s.green.absentSeats = s.green.absentSeats.filter((x) => x !== cmd.seat)
      if (cmd.absent) s.green.absentSeats.push(cmd.seat)
      return `${cmd.seat} ${cmd.absent ? '未出席（保留）' : '取消未出席'}`
    }

    // ===== 隱藏任務 / 揭曉 / 閉幕 =====
    case 'MYSTERY_PHASE':
      if (s.scene !== 'S07') reject('請先切到隱藏任務')
      s.mystery = { phase: cmd.phase, phaseAt: now }
      return `隱藏任務：${cmd.phase}`
    case 'FINALE_PHASE':
      if (s.scene !== 'S08') reject('請先切到福袋揭曉')
      if (cmd.phase === 'grandCelebration') reject('請使用「播放大獎慶祝」')
      s.finale = { phase: cmd.phase, phaseAt: now }
      return `福袋揭曉：${cmd.phase}`
    case 'GRAND_CONFIRM': {
      const a = s.awards.find((x) => x.awardId === cmd.awardId && x.status === 'issued') ?? reject('必須從已發出的紅袋中選擇得主')
      const name = cmd.displayName.trim() || a!.playerLabel
      s.grand = { ...s.grand, awardId: a!.awardId, displayName: name, confirmedAt: now, skipped: false }
      return `千元大獎確認：${name}`
    }
    case 'GRAND_CELEBRATE':
      if (s.scene !== 'S08') reject('請先切到福袋揭曉')
      if (!s.grand.awardId) reject('尚未確認千元大獎實際得主')
      s.grand.playId += 1
      s.finale = { phase: 'grandCelebration', phaseAt: now }
      return '播放千元大獎慶祝'
    case 'GRAND_CLEAR':
      s.grand = { awardId: null, displayName: null, confirmedAt: null, playId: s.grand.playId, skipped: false }
      if (s.finale.phase === 'grandCelebration') s.finale = { phase: 'grandWait', phaseAt: now }
      return '清除千元大獎登記'
    case 'GRAND_SKIP':
      if (cmd.skipped && s.grand.awardId) reject('已登記得主，請先清除')
      s.grand.skipped = cmd.skipped
      return cmd.skipped ? '千元大獎本場不揭曉' : '取消略過大獎'
    case 'PHOTO_MODE':
      s.closing.photoMode = cmd.on
      return cmd.on ? '合照模式' : '離開合照模式'
  }
}
