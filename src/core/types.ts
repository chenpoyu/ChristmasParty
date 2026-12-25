// ===== 基本 ID =====
export const SCENE_IDS = ['S01', 'S02', 'S03', 'S04', 'S05', 'S06', 'S07', 'S08', 'S09'] as const
export type SceneId = (typeof SCENE_IDS)[number]
export type Mode = 'live' | 'rehearsal'
export type GameKey = 'zhuyin' | 'quiz'
export type AwardBucket = 'S04' | 'S05' | 'S06' | 'MAKEUP'
/** 題目難度：低 1 分、中 2 分、高 3 分（Gate 2.1） */
export type Difficulty = 'low' | 'mid' | 'high'
export const GAME_SCENE: Record<GameKey, 'S05' | 'S06'> = { zhuyin: 'S05', quiz: 'S06' }

// ===== 設定資料（config/*.json） =====
export interface SceneConfig {
  id: SceneId
  title: string
  plannedStart: string | null
  plannedEnd: string | null
  animationSeconds: number | null
  redBagQuota: number
  hiddenBeforeScene: boolean
}
export interface EventConfig {
  schemaVersion: number
  eventId: string
  company: string
  title: string
  tagline: string
  organizer: string
  date: string
  startTime: string
  endTime: string
  maxParticipants: number
  scenes: SceneConfig[]
  bingo: {
    drawMin: number
    drawMax: number
    cardSize: number
    freeCenter: boolean
    maxUniqueWinners: number
    rollAnimationSeconds: number
    revealAnimationSeconds: number
  }
  prizes: {
    green: { count: number; unitValueTwd: number; seatLabels: string[] }
    red: { count: number; perSceneQuota: Record<'S04' | 'S05' | 'S06', number>; composition?: { valueTwd: number; count: number }[] }
    grandPrize: { insideRedPool: boolean; celebrationAmountTwd: number; extraDraw: boolean }
  }
}
export interface BingoCard {
  cardId: string
  grid: number[][]
}
export interface BingoCardSet {
  schemaVersion: number
  cardSetId: string
  range: { min: number; max: number }
  size: number
  freeCenter: boolean
  cards: BingoCard[]
}
export type QuestionRole = 'warmup' | 'recommended' | 'backup' | 'review'
export interface ZhuyinQuestion {
  id: string
  label: string
  role: QuestionRole
  difficulty: Difficulty
  points: number
  category: string
  code: string[]
  answer: string
  hint: string
  extraHint: string
  durationSeconds: number
  needsReview: boolean
}
export interface QuizQuestion {
  id: string
  role: QuestionRole
  difficulty: Difficulty
  points: number
  type: 'choice' | 'boolean' | 'open'
  category: string
  prompt: string
  options?: { key: string; text: string }[]
  correctKey?: string
  correct?: boolean
  acceptedAnswers?: string[]
  explanation: string
  durationSeconds: number
  needsReview: boolean
}
export interface QuestionBank {
  schemaVersion: number
  rules: {
    defaultOrder: Record<GameKey, string[]>
    backups: Record<GameKey, string[]>
    points: Record<Difficulty, number>
    durationSeconds: Record<Difficulty, number>
    zhuyinLength: Record<Difficulty, [number, number]>
  }
  zhuyin: ZhuyinQuestion[]
  quiz: QuizQuestion[]
}
export interface EventData {
  config: EventConfig
  cardSet: BingoCardSet
  bank: QuestionBank
}

// ===== 權威狀態 =====
export interface TimerState {
  status: 'idle' | 'running' | 'paused'
  durationMs: number
  deadline: number | null
  remainingMs: number
  visible: boolean
  label: string
}
export interface OpeningState {
  status: 'ready' | 'playing' | 'paused' | 'finished'
  playId: number
  startedAt: number | null
  offsetMs: number
}
export interface DrawRecord {
  drawId: string
  number: number
  at: number
  source: 'machine' | 'manual'
}
export interface PendingDraw {
  drawId: string
  number: number
  createdAt: number
  rollMs: number
  revealMs: number
}
export type LineId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'C1' | 'C2' | 'C3' | 'C4' | 'C5' | 'D1' | 'D2'
export interface BingoCheck {
  checkId: string
  cardId: string
  playerLabel: string
  drawCount: number
  lines: LineId[]
  lineNumbers: number[][]
  status: 'valid' | 'invalid' | 'awarded' | 'dismissed'
  reason: string | null
  at: number
}
export interface BingoState {
  drawn: DrawRecord[]
  pending: PendingDraw | null
  undone: DrawRecord[]
  fastMode: boolean
  paused: boolean
  /** 暫停原因（Gate 2 新增；舊快照沒有此欄位時視為核對） */
  pauseReason?: 'check' | 'manual' | 'emergency'
  checks: BingoCheck[]
}
export interface LotteryCandidate {
  key: string
  label: string
  cardId?: string
  checkId?: string
  participantId?: string
}
export interface Lottery {
  lotteryId: string
  purpose: 'bingo-tie' | 'makeup' | 'contest-tie'
  game?: GameKey
  candidates: LotteryCandidate[]
  slots: number
  winners: string[]
  status: 'drawn' | 'confirmed' | 'cancelled'
  createdAt: number
  resolvedAt: number | null
  visible: boolean
}
export interface QAState {
  currentId: string | null
  phase: 'idle' | 'shown' | 'revealed'
  hintLevel: 0 | 1 | 2
  lockedKey: string | null
  /** 鎖定選項的同仁（Gate 2.1） */
  lockedBy?: string | null
  judged: 'correct' | 'wrong' | null
  judgeSeq: number
  /** 最近一次判定的同仁與判定時間（投影端用於短暫回饋，Gate 2.1） */
  judgedBy?: string | null
  judgedAt?: number | null
  wrongKeys: string[]
  showSeq: number
  history: Record<string, 'shown' | 'awarded' | 'skipped' | 'scored'>
}

// ===== 積分競賽（Gate 2.1） =====
export interface Participant {
  participantId: string
  name: string
  createdAt: number
  /** 軟刪除：沒有任何作答紀錄才可移除；紀錄保留 */
  removed: boolean
}
/** 每一次作答判定（答對／答錯）都留一筆；更正以 voided 標記，不刪除 */
export interface Attempt {
  attemptId: string
  game: GameKey
  questionId: string
  participantId: string
  result: 'correct' | 'wrong'
  /** 主賽得分（暖身、決勝、加碼為 0） */
  points: number
  kind: 'main' | 'warmup' | 'tiebreak' | 'makeup'
  tiebreakId: string | null
  at: number
  voided: boolean
  voidedAt: number | null
  voidReason: string | null
}
export interface Tiebreak {
  tiebreakId: string
  /** 受影響的同分者（全部） */
  candidates: string[]
  /** 需要決定的名額 */
  slots: number
  /** 決勝取得名額者（依取得順序） */
  winners: string[]
  /** 已使用的決勝題 */
  questionIds: string[]
  lotteryId: string | null
  status: 'open' | 'resolved'
}
export interface Settlement {
  settlementId: string
  at: number
  quota: number
  /** 結算當下的排名快照 */
  ranking: { participantId: string; name: string; points: number; rank: number }[]
  /** 直接取得名額者（不含同分決勝） */
  secured: string[]
  tiebreak: Tiebreak | null
  status: 'pending' | 'confirmed' | 'cancelled'
  confirmedAt: number | null
}
export interface ContestState {
  /** 正式出題順序（主持人可調整） */
  plan: string[]
  status: 'open' | 'settling' | 'settled'
  settlements: Settlement[]
  board: { visible: boolean; seq: number; final: boolean }
}
export interface Award {
  awardId: string
  kind: 'red'
  bucket: AwardBucket
  refType: 'card' | 'question' | 'lottery' | 'contest'
  refId: string
  playerLabel: string
  status: 'issued' | 'revoked'
  createdAt: number
  revokedAt: number | null
  revokeReason: 'notDelivered' | 'returned' | null
  meta: {
    checkId?: string
    lineNumbers?: number[][]
    lotteryId?: string
    game?: GameKey
    participantId?: string
    settlementId?: string
    rank?: number
    points?: number
    viaTiebreak?: boolean
  }
}
export interface GreenClaim {
  claimId: string
  seat: string
  playerLabel: string
  usedReserved: boolean
  status: 'claimed' | 'revoked'
  at: number
}
export type MysteryPhase = 'dark' | 'suspense' | 'santa' | 'reveal' | 'claiming'
export const MYSTERY_PHASES: MysteryPhase[] = ['dark', 'suspense', 'santa', 'reveal', 'claiming']
export type FinalePhase =
  | 'intro'
  | 'greenCountdown'
  | 'greenOpen'
  | 'redCountdown'
  | 'redOpen'
  | 'grandWait'
  | 'grandCelebration'
  | 'done'
export const FINALE_PHASES: FinalePhase[] = [
  'intro',
  'greenCountdown',
  'greenOpen',
  'redCountdown',
  'redOpen',
  'grandWait',
  'grandCelebration',
  'done',
]
export interface LogEntry {
  rev: number
  at: number
  type: string
  summary: string
}
export const STATE_SCHEMA_VERSION = 2
export interface EventState {
  /** 1 = Gate 1/2；2 = Gate 2.1（新增名冊、積分、結算、待機目標時間）。讀取時以 migrateState 升級 */
  schemaVersion: 1 | 2
  cardSetId: string
  sessionId: string
  mode: Mode
  revision: number
  writerEpoch: number
  createdAt: number
  updatedAt: number
  scene: SceneId
  sceneEnteredAt: number
  transitionId: number
  emergency: { stopped: boolean; at: number | null }
  audio: { muted: boolean; master: number; bgm: 'synth' | 'off' | 'file'; testSeq: number }
  timer: TimerState
  opening: OpeningState
  /** 待機倒數目標時間（null＝活動日 12:00），只影響顯示，不會自動開始 */
  standby: { targetAt: number | null; delayedMs: number }
  bingo: BingoState
  lotteries: Lottery[]
  activeLotteryId: string | null
  makeup: { enabled: boolean }
  qa: Record<GameKey, QAState>
  roster: Participant[]
  attempts: Attempt[]
  contest: Record<GameKey, ContestState>
  awards: Award[]
  green: { claims: GreenClaim[]; absentSeats: string[] }
  mystery: { phase: MysteryPhase; phaseAt: number }
  finale: { phase: FinalePhase; phaseAt: number }
  grand: { awardId: string | null; displayName: string | null; confirmedAt: number | null; playId: number; skipped: boolean }
  closing: { photoMode: boolean }
  processed: string[]
  log: LogEntry[]
}

// ===== 指令 =====
type C<T extends string, P = {}> = { id: string; type: T } & P
export type Command =
  | C<'SCENE_GOTO', { scene: SceneId }>
  | C<'EMERGENCY_STOP'>
  | C<'EMERGENCY_RESUME'>
  | C<'AUDIO_SET', { muted?: boolean; master?: number; bgm?: 'synth' | 'off' | 'file' }>
  | C<'AUDIO_TEST'>
  | C<'START_NOW'>
  | C<'STANDBY_DELAY', { ms: number }>
  | C<'STANDBY_RESET'>
  | C<'OPENING_PLAY'>
  | C<'OPENING_PAUSE'>
  | C<'OPENING_RESUME'>
  | C<'OPENING_SKIP'>
  | C<'OPENING_REPLAY'>
  | C<'TIMER_SET', { durationMs: number; label?: string; visible?: boolean }>
  | C<'TIMER_START'>
  | C<'TIMER_PAUSE'>
  | C<'TIMER_RESUME'>
  | C<'TIMER_EXTEND', { ms: number }>
  | C<'TIMER_VISIBLE', { visible: boolean }>
  | C<'BINGO_DRAW'>
  | C<'BINGO_REVEAL', { drawId: string }>
  | C<'BINGO_MANUAL', { number: number }>
  | C<'BINGO_UNDO_LAST', { confirmCorrected: boolean }>
  | C<'BINGO_FAST', { on: boolean }>
  | C<'BINGO_PAUSE', { on: boolean }>
  | C<'BINGO_CHECK', { cardId: string; playerLabel: string }>
  | C<'BINGO_CHECK_DISMISS', { checkId: string }>
  | C<'BINGO_AWARD', { checkId: string }>
  | C<'BINGO_TIE_LOTTERY', { checkIds: string[] }>
  | C<'MAKEUP_SET', { enabled: boolean }>
  | C<'MAKEUP_LOTTERY', { labels: string[]; slots: number }>
  | C<'LOTTERY_CONFIRM', { lotteryId: string }>
  | C<'LOTTERY_CANCEL', { lotteryId: string }>
  | C<'LOTTERY_VISIBLE', { lotteryId: string; visible: boolean }>
  | C<'QA_SELECT', { game: GameKey; questionId: string }>
  | C<'QA_HINT', { game: GameKey; level: 0 | 1 | 2 }>
  | C<'QA_LOCK', { game: GameKey; key: string | null; participantId?: string | null }>
  | C<'QA_JUDGE', { game: GameKey; correct: boolean; participantId?: string | null }>
  | C<'QA_REVEAL', { game: GameKey }>
  | C<'QA_AWARD', { game: GameKey; playerLabel: string; participantId?: string }>
  | C<'QA_SKIP', { game: GameKey }>
  | C<'QA_CLEAR', { game: GameKey }>
  | C<'ROSTER_ADD', { name: string }>
  | C<'ROSTER_RENAME', { participantId: string; name: string }>
  | C<'ROSTER_REMOVE', { participantId: string }>
  | C<'ATTEMPT_VOID', { attemptId: string; reason: string }>
  | C<'CONTEST_PLAN', { game: GameKey; plan: string[] }>
  | C<'BOARD_SHOW', { game: GameKey; visible: boolean; final?: boolean }>
  | C<'CONTEST_SETTLE', { game: GameKey }>
  | C<'CONTEST_REOPEN', { game: GameKey }>
  | C<'TIEBREAK_QUESTION', { game: GameKey; questionId: string }>
  | C<'TIEBREAK_LOTTERY', { game: GameKey }>
  | C<'CONTEST_CONFIRM', { game: GameKey; settlementId: string }>
  | C<'AWARD_REVOKE', { awardId: string; reason: 'notDelivered' | 'returned' }>
  | C<'AWARD_RENAME', { awardId: string; playerLabel: string }>
  | C<'GREEN_CLAIM', { seat: string; playerLabel?: string; useReserved?: boolean }>
  | C<'GREEN_REVOKE', { claimId: string }>
  | C<'GREEN_ABSENT', { seat: string; absent: boolean }>
  | C<'MYSTERY_PHASE', { phase: MysteryPhase }>
  | C<'FINALE_PHASE', { phase: FinalePhase }>
  | C<'GRAND_CONFIRM', { awardId: string; displayName: string }>
  | C<'GRAND_CELEBRATE'>
  | C<'GRAND_CLEAR'>
  | C<'GRAND_SKIP', { skipped: boolean }>
  | C<'PHOTO_MODE', { on: boolean }>
  | C<'TAKEOVER', { writerEpoch: number }>

export type CommandType = Command['type']
export type CommandInput = Command extends infer T ? (T extends { id: string } ? Omit<T, 'id'> : never) : never

export interface ApplyContext {
  now: number
  /** 回傳 [0, n) 的均勻整數 */
  randomInt: (n: number) => number
  newId: (prefix: string) => string
  data: EventData
}
export type ApplyResult =
  | { ok: true; state: EventState; duplicate?: boolean }
  | { ok: false; error: string }
