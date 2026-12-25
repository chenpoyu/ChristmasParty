import type { Attempt, Award, AwardBucket, ContestState, EventData, EventState, GameKey, Mode, Participant, QAState, SceneId, Settlement, Tiebreak } from './types'
import { SCENE_IDS, STATE_SCHEMA_VERSION } from './types'

export const OPENING_DURATION_MS = 20_000
export const MAX_PROCESSED = 1000
export const MAX_LOG = 400

const emptyQA = (): QAState => ({
  currentId: null,
  phase: 'idle',
  hintLevel: 0,
  lockedKey: null,
  judged: null,
  judgeSeq: 0,
  wrongKeys: [],
  showSeq: 0,
  history: {},
  lockedBy: null,
  judgedBy: null,
  judgedAt: null,
})

export const MAX_ROSTER = 15

const emptyContest = (plan: string[]): ContestState => ({
  plan: plan.slice(),
  status: 'open',
  settlements: [],
  board: { visible: false, seq: 0, final: false },
})

export function createInitialState(mode: Mode, sessionId: string, now: number, data: EventData): EventState {
  return {
    schemaVersion: STATE_SCHEMA_VERSION,
    cardSetId: data.cardSet.cardSetId,
    sessionId,
    mode,
    revision: 0,
    writerEpoch: 1,
    createdAt: now,
    updatedAt: now,
    scene: 'S01',
    sceneEnteredAt: now,
    transitionId: 0,
    emergency: { stopped: false, at: null },
    audio: { muted: false, master: 0.8, bgm: 'synth', testSeq: 0 },
    timer: { status: 'idle', durationMs: 0, deadline: null, remainingMs: 0, visible: false, label: '' },
    opening: { status: 'ready', playId: 0, startedAt: null, offsetMs: 0 },
    standby: { targetAt: null, delayedMs: 0 },
    bingo: { drawn: [], pending: null, undone: [], fastMode: false, paused: false, checks: [] },
    lotteries: [],
    activeLotteryId: null,
    makeup: { enabled: false },
    qa: { zhuyin: emptyQA(), quiz: emptyQA() },
    roster: [],
    attempts: [],
    contest: { zhuyin: emptyContest(data.bank.rules.defaultOrder.zhuyin), quiz: emptyContest(data.bank.rules.defaultOrder.quiz) },
    awards: [],
    green: { claims: [], absentSeats: [] },
    mystery: { phase: 'dark', phaseAt: now },
    finale: { phase: 'intro', phaseAt: now },
    grand: { awardId: null, displayName: null, confirmedAt: null, playId: 0, skipped: false },
    closing: { photoMode: false },
    processed: [],
    log: [],
  }
}

// ===== 衍生查詢（Host 與測試共用） =====
export const activeAwards = (s: EventState): Award[] => s.awards.filter((a) => a.status === 'issued')
export const redIssued = (s: EventState): number => activeAwards(s).length
export const bucketIssued = (s: EventState, b: AwardBucket): number => activeAwards(s).filter((a) => a.bucket === b).length
export const drawnNumbers = (s: EventState): number[] => s.bingo.drawn.map((d) => d.number)
export const activeGreen = (s: EventState) => s.green.claims.filter((c) => c.status === 'claimed')
export const sceneIndex = (id: SceneId): number => SCENE_IDS.indexOf(id)

export function redTotal(data: EventData): number {
  return data.config.prizes.red.count
}
export function bucketQuota(data: EventData, b: AwardBucket): number {
  if (b === 'MAKEUP') return data.config.prizes.red.count
  return data.config.prizes.red.perSceneQuota[b]
}
/** 加碼環節可用份數 = 全場上限 − 已發出（不論來源）− 尚未結算的積分關卡保留份數 */
export function makeupRemaining(s: EventState, data: EventData): number {
  return Math.max(0, redTotal(data) - redIssued(s) - contestReserved(s, data))
}

export function normalizeLabel(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLowerCase()
}

export function timerRemaining(t: EventState['timer'], now: number): number {
  if (t.status === 'running' && t.deadline !== null) return Math.max(0, t.deadline - now)
  return t.remainingMs
}

export function openingProgress(o: EventState['opening'], now: number): number {
  if (o.status === 'finished') return OPENING_DURATION_MS
  if (o.status === 'playing' && o.startedAt !== null) return Math.min(OPENING_DURATION_MS, Math.max(0, now - o.startedAt))
  return o.offsetMs
}

export function qaBucket(game: GameKey): 'S05' | 'S06' {
  return game === 'zhuyin' ? 'S05' : 'S06'
}

/**
 * 快照升級：schemaVersion 1（Gate 1/2）→ 2（Gate 2.1）。
 * 只補上新欄位的預設值，不刪除、不改寫任何既有紀錄（抽號、核對、獎項、綠袋、紀錄檔）。
 * 舊題庫的出題紀錄（history）保留；舊的單題紅袋（refType 'question'）照原樣保留在 ledger。
 */
export function migrateState(raw: EventState, data: EventData): EventState {
  const s = structuredClone(raw) as EventState & Record<string, unknown>
  if (s.schemaVersion === STATE_SCHEMA_VERSION) return s
  s.standby ??= { targetAt: null, delayedMs: 0 }
  s.roster ??= []
  s.attempts ??= []
  s.contest ??= {
    zhuyin: emptyContest(data.bank.rules.defaultOrder.zhuyin),
    quiz: emptyContest(data.bank.rules.defaultOrder.quiz),
  }
  for (const g of ['zhuyin', 'quiz'] as const) {
    s.qa[g].lockedBy ??= null
    s.qa[g].judgedBy ??= null
    s.qa[g].judgedAt ??= null
  }
  s.schemaVersion = STATE_SCHEMA_VERSION
  return s
}

// ===== 積分競賽衍生查詢 =====
export const activeRoster = (s: EventState): Participant[] => s.roster.filter((p) => !p.removed)
export const participantName = (s: EventState, id: string | null | undefined): string =>
  (id && s.roster.find((p) => p.participantId === id)?.name) || '—'
export const validAttempts = (s: EventState, game: GameKey): Attempt[] => s.attempts.filter((a) => a.game === game && !a.voided)
/** 該題的有效作答（主賽、暖身、決勝、加碼都算；用於「每題一位得分者」與「答錯者不可再搶」） */
export const questionAttempts = (s: EventState, game: GameKey, qid: string): Attempt[] =>
  validAttempts(s, game).filter((a) => a.questionId === qid)
export const questionScorer = (s: EventState, game: GameKey, qid: string): Attempt | undefined =>
  questionAttempts(s, game, qid).find((a) => a.result === 'correct')

export interface RankRow {
  participantId: string
  name: string
  points: number
  rank: number
  /** 最後一次得分時間（僅供 Host 參考，不作為排名依據） */
  lastAt: number
  correct: number
}
/** 由有效得分帳本計算排行榜：只列出有得分者；同分同名次（1,1,3）；同分內依名稱排序 */
export function ranking(s: EventState, game: GameKey): RankRow[] {
  const m = new Map<string, RankRow>()
  for (const a of validAttempts(s, game)) {
    if (a.kind !== 'main' || a.result !== 'correct' || a.points <= 0) continue
    const r = m.get(a.participantId) ?? { participantId: a.participantId, name: participantName(s, a.participantId), points: 0, rank: 0, lastAt: 0, correct: 0 }
    r.points += a.points
    r.correct += 1
    r.lastAt = Math.max(r.lastAt, a.at)
    m.set(a.participantId, r)
  }
  const rows = [...m.values()].sort((x, y) => y.points - x.points || x.name.localeCompare(y.name, 'zh-Hant'))
  rows.forEach((r, i) => (r.rank = i > 0 && rows[i - 1].points === r.points ? rows[i - 1].rank : i + 1))
  return rows
}

/** 依名額計算結算：同分跨越分界線時列出同分者與剩餘名額 */
export function planSettlement(rows: RankRow[], quota: number): { secured: string[]; tie: { candidates: string[]; slots: number } | null } {
  const secured: string[] = []
  let i = 0
  while (i < rows.length && secured.length < quota) {
    const group = rows.filter((r) => r.points === rows[i].points)
    const left = quota - secured.length
    if (group.length <= left) secured.push(...group.map((r) => r.participantId))
    else return { secured, tie: { candidates: group.map((r) => r.participantId), slots: left } }
    i += group.length
  }
  return { secured, tie: null }
}

export const currentSettlement = (s: EventState, game: GameKey): Settlement | undefined =>
  s.contest[game].settlements.find((x) => x.status !== 'cancelled' && (x.status === 'pending' || x.status === 'confirmed'))
export function settlementWinners(st: Settlement): string[] {
  return [...st.secured, ...(st.tiebreak?.winners ?? [])]
}
export const tiebreakRemaining = (tb: Tiebreak | null): number => (tb ? tb.slots - tb.winners.length : 0)
export const tiebreakEligible = (tb: Tiebreak): string[] => tb.candidates.filter((c) => !tb.winners.includes(c))
/** 已出過（主賽、暖身、決勝）的題目 */
export const usedQuestionIds = (s: EventState, game: GameKey): Set<string> => new Set(Object.keys(s.qa[game].history))

export function contestQuota(data: EventData, game: GameKey): number {
  return data.config.prizes.red.perSceneQuota[qaBucket(game)]
}
/** 尚未確認結算的積分關卡保留的紅袋（加碼不得動用） */
export function contestReserved(s: EventState, data: EventData): number {
  let n = 0
  for (const g of ['zhuyin', 'quiz'] as const) {
    if (s.contest[g].status !== 'settled') n += Math.max(0, contestQuota(data, g) - bucketIssued(s, qaBucket(g)))
  }
  return n
}
