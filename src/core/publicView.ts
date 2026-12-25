import {
  activeAwards,
  activeGreen,
  bucketIssued,
  contestQuota,
  participantName,
  questionScorer,
  ranking,
  redIssued,
  sceneIndex,
  settlementWinners,
  tiebreakEligible,
  tiebreakRemaining,
} from './state'
import type { Difficulty, EventData, EventState, FinalePhase, GameKey, MysteryPhase, Mode, SceneId } from './types'

/**
 * 投影安全快照：Presenter 只拿得到這份資料。
 * 不包含：未揭曉答案、S07 前的座號資訊、紅袋金額、備用題、needsReview 題、主持人備註。
 * 注意：這是現場畫面隔離，不是資訊安全邊界（純前端資料仍可由開發者工具取得）。
 */
export interface PublicState {
  sessionId: string
  mode: Mode
  revision: number
  scene: SceneId
  sceneEnteredAt: number
  transitionId: number
  emergency: boolean
  audio: { muted: boolean; master: number; bgm: 'synth' | 'off' | 'file'; testSeq: number }
  timer: EventState['timer']
  opening: EventState['opening']
  bingo: {
    drawn: number[]
    drawnCount: number
    pending: { drawId: string; number: number; createdAt: number; rollMs: number; revealMs: number } | null
    lastDrawId: string | null
    fastMode: boolean
    paused: boolean
    pauseReason: 'check' | 'manual' | 'emergency' | null
    winners: { cardId: string; playerLabel: string }[]
    quota: number
  }
  lottery: {
    lotteryId: string
    purpose: 'bingo-tie' | 'makeup' | 'contest-tie'
    candidates: { key: string; label: string; cardId?: string }[]
    slots: number
    winners: string[]
    status: 'drawn' | 'confirmed' | 'cancelled'
    createdAt: number
  } | null
  qa: Record<GameKey, PublicQuestion | null>
  /** 積分排行榜（只在該關場景且主持人開啟時存在；只列出有得分的同仁） */
  board: Record<GameKey, PublicBoard | null>
  red: { issued: number; total: number; scene: { S04: number; S05: number; S06: number } }
  mystery: { phase: MysteryPhase; phaseAt: number; claimedSeats: string[] | null; seatCount: number }
  finale: { phase: FinalePhase; phaseAt: number; grand: { displayName: string; amountTwd: number; playId: number } | null }
  photoMode: boolean
  standby: { targetAt: number | null; delayedMs: number }
}

export interface PublicQuestion {
  game: GameKey
  id: string
  showSeq: number
  isWarmup: boolean
  isMakeup: boolean
  category: string
  phase: 'shown' | 'revealed'
  // 注音
  code?: string[]
  label?: string
  hint?: string
  extraHint?: string
  answer?: string
  // 搶答
  type?: 'choice' | 'boolean' | 'open'
  prompt?: string
  options?: { key: string; text: string }[]
  lockedKey?: string | null
  wrongKeys?: string[]
  correctKey?: string
  explanation?: string
  judged: 'correct' | 'wrong' | null
  judgeSeq: number
  winnerLabel: string | null
  // Gate 2.1：積分
  kind: 'main' | 'warmup' | 'tiebreak' | 'makeup'
  difficulty?: Difficulty
  points: number
  /** 正式出題的題次（暖身、決勝、加碼為 null） */
  order: { n: number; total: number } | null
  lockedName: string | null
  judgedName: string | null
  judgedAt: number | null
  /** 本題得分者（主賽：姓名＋本題得分＋累計） */
  scorer: { name: string; points: number; total: number } | null
}

export interface PublicBoard {
  game: GameKey
  title: string
  seq: number
  final: boolean
  done: number
  planned: number
  quota: number
  rows: { name: string; points: number; rank: number; inZone: boolean; tie: boolean; winner: boolean; pending: boolean }[]
  /** 同分決勝：受影響者與剩餘名額 */
  tie: { names: string[]; slots: number } | null
  settled: boolean
}

const BOARD_TITLE: Record<GameKey, string> = { zhuyin: '聖誕密碼・注音積分戰', quiz: '歡樂聖誕・知識搶答王' }

function boardView(s: EventState, data: EventData, game: GameKey): PublicBoard | null {
  const c = s.contest[game]
  if (!c.board.visible || s.scene !== (game === 'zhuyin' ? 'S05' : 'S06')) return null
  const qa = s.qa[game]
  const quota = contestQuota(data, game)
  const all = ranking(s, game)
  const st = c.settlements.find((x) => x.status === 'pending' || x.status === 'confirmed')
  const winners = st ? settlementWinners(st) : []
  const tieIds = st?.tiebreak && tiebreakRemaining(st.tiebreak) > 0 ? tiebreakEligible(st.tiebreak) : []
  // 前六名；若同分跨越得獎分界線，完整列出該分數的所有同分者
  const edge = all[quota - 1]?.points
  const rows = all.filter((r, i) => i < 6 || (edge !== undefined && r.points === edge))
  const done = c.plan.filter((id) => qa.history[id] && (qa.history[id] !== 'shown' || id !== qa.currentId || qa.phase === 'revealed')).length
  return {
    game,
    title: BOARD_TITLE[game],
    seq: c.board.seq,
    final: c.board.final,
    done,
    planned: c.plan.length,
    quota,
    rows: rows.map((r) => ({
      name: r.name,
      points: r.points,
      rank: r.rank,
      inZone: r.rank <= quota,
      tie: tieIds.includes(r.participantId),
      // 得獎標籤只在主持人確認發獎後顯示；待確認期間為 pending
      winner: c.status === 'settled' && winners.includes(r.participantId),
      pending: c.status !== 'settled' && !!st && winners.includes(r.participantId),
    })),
    tie: st?.tiebreak && tiebreakRemaining(st.tiebreak) > 0 ? { names: tieIds.map((id) => participantName(s, id)), slots: tiebreakRemaining(st.tiebreak) } : null,
    settled: c.status === 'settled',
  }
}

function questionView(s: EventState, data: EventData, game: GameKey): PublicQuestion | null {
  const qa = s.qa[game]
  if (!qa.currentId || qa.phase === 'idle') return null
  const revealed = qa.phase === 'revealed'
  const award = activeAwards(s).find((a) => a.refType === 'question' && a.refId === qa.currentId)
  const qid = qa.currentId
  const bankQ = game === 'zhuyin' ? data.bank.zhuyin.find((x) => x.id === qid) : data.bank.quiz.find((x) => x.id === qid)
  if (!bankQ) return null
  // 決勝題在發獎後仍視為決勝題（不顯示主賽分數）
  const isTie = s.contest[game].settlements.some((x) => x.status !== 'cancelled' && x.tiebreak?.questionIds.includes(qid))
  const kind = bankQ.role === 'warmup' ? 'warmup' : isTie ? 'tiebreak' : s.makeup.enabled ? 'makeup' : 'main'
  const planIdx = s.contest[game].plan.indexOf(qid)
  const sc = questionScorer(s, game, qid)
  const total = sc ? (ranking(s, game).find((r) => r.participantId === sc.participantId)?.points ?? 0) : 0
  const base = {
    game,
    id: qid,
    showSeq: qa.showSeq,
    phase: qa.phase,
    judged: qa.judged,
    judgeSeq: qa.judgeSeq,
    isMakeup: s.makeup.enabled,
    winnerLabel: award ? award.playerLabel : null,
    kind,
    difficulty: bankQ.difficulty,
    points: bankQ.points,
    order: kind === 'main' && planIdx >= 0 ? { n: planIdx + 1, total: s.contest[game].plan.length } : null,
    lockedName: qa.lockedBy ? participantName(s, qa.lockedBy) : null,
    judgedName: qa.judgedBy ? participantName(s, qa.judgedBy) : null,
    judgedAt: qa.judgedAt ?? null,
    scorer: sc ? { name: participantName(s, sc.participantId), points: sc.points, total } : null,
  } as const
  if (game === 'zhuyin') {
    const q = data.bank.zhuyin.find((x) => x.id === qa.currentId)
    if (!q) return null
    return {
      ...base,
      isWarmup: q.role === 'warmup',
      category: q.category,
      label: q.role === 'warmup' ? '暖身題' : q.label,
      code: q.code,
      hint: qa.hintLevel >= 1 || revealed ? q.hint : undefined,
      extraHint: qa.hintLevel >= 2 || revealed ? q.extraHint : undefined,
      answer: revealed ? q.answer : undefined,
    }
  }
  const q = data.bank.quiz.find((x) => x.id === qa.currentId)
  if (!q) return null
  const options =
    q.type === 'choice'
      ? q.options
      : q.type === 'boolean'
        ? [
            { key: 'T', text: '是 ○' },
            { key: 'F', text: '非 ✕' },
          ]
        : undefined
  return {
    ...base,
    isWarmup: q.role === 'warmup',
    category: q.category,
    type: q.type,
    prompt: q.prompt,
    options,
    lockedKey: qa.lockedKey,
    wrongKeys: qa.wrongKeys,
    correctKey: revealed ? (q.type === 'boolean' ? (q.correct ? 'T' : 'F') : q.correctKey) : undefined,
    explanation: revealed ? q.explanation : undefined,
  }
}

export function toPublic(s: EventState, data: EventData): PublicState {
  const lot = s.lotteries.find((l) => l.lotteryId === s.activeLotteryId && l.visible) ?? null
  const showSeats = s.scene === 'S07' && (s.mystery.phase === 'reveal' || s.mystery.phase === 'claiming')
  const showSeatsLater = sceneIndex(s.scene) > sceneIndex('S07')
  const grandVisible = s.scene === 'S08' && s.finale.phase === 'grandCelebration' && s.grand.awardId && s.grand.displayName
  return {
    sessionId: s.sessionId,
    mode: s.mode,
    revision: s.revision,
    scene: s.scene,
    sceneEnteredAt: s.sceneEnteredAt,
    transitionId: s.transitionId,
    emergency: s.emergency.stopped,
    audio: { ...s.audio },
    timer: { ...s.timer },
    opening: { ...s.opening },
    bingo: {
      drawn: s.bingo.drawn.map((d) => d.number),
      drawnCount: s.bingo.drawn.length,
      pending: s.bingo.pending ? { ...s.bingo.pending } : null,
      lastDrawId: s.bingo.drawn.length ? s.bingo.drawn[s.bingo.drawn.length - 1].drawId : null,
      fastMode: s.bingo.fastMode,
      paused: s.bingo.paused,
      pauseReason: s.bingo.paused ? (s.bingo.pauseReason ?? 'check') : null,
      winners: activeAwards(s)
        .filter((a) => a.refType === 'card')
        .map((a) => ({ cardId: a.refId, playerLabel: a.playerLabel })),
      quota: data.config.bingo.maxUniqueWinners,
    },
    lottery: lot
      ? {
          lotteryId: lot.lotteryId,
          purpose: lot.purpose,
          candidates: lot.candidates.map((c) => ({ key: c.key, label: c.label, cardId: c.cardId })),
          slots: lot.slots,
          winners: lot.winners,
          status: lot.status,
          createdAt: lot.createdAt,
        }
      : null,
    qa: { zhuyin: questionView(s, data, 'zhuyin'), quiz: questionView(s, data, 'quiz') },
    board: { zhuyin: boardView(s, data, 'zhuyin'), quiz: boardView(s, data, 'quiz') },
    standby: { targetAt: s.standby.targetAt, delayedMs: s.standby.delayedMs },
    red: {
      issued: redIssued(s),
      total: data.config.prizes.red.count,
      scene: { S04: bucketIssued(s, 'S04'), S05: bucketIssued(s, 'S05'), S06: bucketIssued(s, 'S06') },
    },
    mystery: {
      phase: s.mystery.phase,
      phaseAt: s.mystery.phaseAt,
      claimedSeats: showSeats || showSeatsLater ? activeGreen(s).map((c) => c.seat) : null,
      seatCount: data.config.prizes.green.count,
    },
    finale: {
      phase: s.finale.phase,
      phaseAt: s.finale.phaseAt,
      grand: grandVisible
        ? { displayName: s.grand.displayName!, amountTwd: data.config.prizes.grandPrize.celebrationAmountTwd, playId: s.grand.playId }
        : null,
    },
    photoMode: s.closing.photoMode,
  }
}
