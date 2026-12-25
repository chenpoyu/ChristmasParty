import { describe, expect, it } from 'vitest'
import { validateBank, validateConfig } from '@/core/data'
import { buildCsv } from '@/core/exportCsv'
import { toPublic } from '@/core/publicView'
import { EVENT_DATA, validateSnapshot } from '@/core/runtime'
import { activeAwards, bucketIssued, contestReserved, makeupRemaining, migrateState, ranking, redIssued } from '@/core/state'
import type { EventState } from '@/core/types'
import { Harness } from './helpers'

/** Gate 2.1：題庫、積分、排行榜、結算、同分決勝、立即開始、遷移、CSV */
const bank = EVENT_DATA.bank
const cfg = EVENT_DATA.config

describe('Gate 2.1 題庫', () => {
  it('S05：W00 暖身＋18 題（12 正式＋6 備用），預設順序與備用題依規格', () => {
    expect(bank.zhuyin).toHaveLength(19)
    expect(bank.zhuyin.filter((q) => q.role === 'warmup').map((q) => q.id)).toEqual(['W00'])
    expect(bank.rules.defaultOrder.zhuyin).toEqual(['M01', 'S01', 'N01', 'M02', 'S03', 'N03', 'M03', 'S04', 'N05', 'M05', 'S05', 'N06'])
    expect(bank.rules.backups.zhuyin).toEqual(['M04', 'M06', 'S02', 'S06', 'N02', 'N04'])
    const w = bank.zhuyin.find((q) => q.id === 'W00')!
    expect(w.code.join('')).toBe('ㄏㄌㄉ')
    expect(w.answer).toBe('紅綠燈')
    expect(w.points).toBe(0)
  })
  it('S06：Q01–Q18（12 正式＋6 備用），舊題 B01／B02／B05／B07 已移除', () => {
    expect(bank.quiz.map((q) => q.id)).toEqual(Array.from({ length: 18 }, (_, i) => `Q${String(i + 1).padStart(2, '0')}`))
    expect(bank.rules.defaultOrder.quiz).toEqual(['Q01', 'Q07', 'Q14', 'Q08', 'Q03', 'Q09', 'Q16', 'Q04', 'Q17', 'Q05', 'Q11', 'Q18'])
    expect(bank.rules.backups.quiz).toEqual(['Q02', 'Q06', 'Q10', 'Q12', 'Q13', 'Q15'])
    const text = JSON.stringify(bank)
    for (const old of ['B01', 'B02', 'B05', 'B07', 'Z01', '聖誕老人']) expect(text).not.toContain(`"${old}"`)
    expect(bank.quiz.every((q) => q.type === 'choice' && q.options?.length === 4)).toBe(true)
  })
  it('難度 → 分數 → 倒數：低 1／15 秒、中 2／20 秒、高 3／30 秒；注音字數符合難度', () => {
    const P = { low: 1, mid: 2, high: 3 }
    const D = { low: 15, mid: 20, high: 30 }
    const L = { low: [3, 4], mid: [5, 5], high: [6, 7] }
    for (const q of [...bank.zhuyin.filter((x) => x.role !== 'warmup'), ...bank.quiz]) {
      expect(q.points, q.id).toBe(P[q.difficulty])
      expect(q.durationSeconds, q.id).toBe(D[q.difficulty])
    }
    for (const q of bank.zhuyin.filter((x) => x.role !== 'warmup')) {
      const [lo, hi] = L[q.difficulty]
      expect(q.code.length, q.id).toBeGreaterThanOrEqual(lo)
      expect(q.code.length, q.id).toBeLessThanOrEqual(hi)
      expect([...q.answer].length, q.id).toBe(q.code.length)
    }
  })
  it('題庫驗證：ID 不重複、暖身答案不可與正式／備用重複、暖身不可計分', () => {
    expect(validateBank(bank)).toEqual([])
    const dupId = structuredClone(bank)
    dupId.quiz[1].id = 'Q01'
    expect(validateBank(dupId).join()).toMatch(/重複/)
    const leak = structuredClone(bank)
    leak.zhuyin.find((q) => q.id === 'W00')!.answer = leak.zhuyin.find((q) => q.id === 'M01')!.answer
    expect(validateBank(leak).join()).toMatch(/暖身/)
    const scored = structuredClone(bank)
    scored.zhuyin.find((q) => q.id === 'W00')!.points = 1
    expect(validateBank(scored).join()).toMatch(/暖身/)
  })
  it('Q18 為假設情境題，不含任何聲音或影像素材', () => {
    const q = bank.quiz.find((x) => x.id === 'Q18')!
    expect(JSON.stringify(q)).not.toMatch(/\.(mp3|wav|ogg|png|jpe?g|webp|mp4)/i)
  })
})

describe('Gate 2.1 獎品配置', () => {
  it('紅袋 9（1000×1、500×1、300×1、200×6）＋綠袋 15×100 ＝ 24 份、NT$4,500；不使用 150 元', () => {
    expect(validateConfig(cfg)).toEqual([])
    const red = cfg.prizes.red
    expect(red.count).toBe(9)
    const comp = red.composition!.flatMap((c) => Array(c.count).fill(c.valueTwd) as number[])
    expect(comp.sort((a, b) => b - a)).toEqual([1000, 500, 300, 200, 200, 200, 200, 200, 200])
    expect(comp).not.toContain(150)
    const redSum = comp.reduce((a, b) => a + b, 0)
    const greenSum = cfg.prizes.green.count * cfg.prizes.green.unitValueTwd
    expect(cfg.prizes.green.count).toBe(15)
    expect(red.count + cfg.prizes.green.count).toBe(24)
    expect(redSum + greenSum).toBe(4500)
    expect(red.perSceneQuota).toEqual({ S04: 3, S05: 3, S06: 3 })
  })
  it('組成改了總額會被驗證擋下', () => {
    const bad = structuredClone(cfg)
    bad.prizes.red.composition![0].count = 2
    expect(validateConfig(bad).length).toBeGreaterThan(0)
  })
})

describe('Gate 2.1 立即開始活動', () => {
  it('S01 → S02 並自動播放；重複／雙擊（不同 id）不重新啟動；同 id 去重', () => {
    const h = new Harness()
    h.ok({ type: 'START_NOW' }, 'start-1')
    expect(h.state.scene).toBe('S02')
    expect(h.state.opening.status).toBe('playing')
    const play = h.state.opening.playId
    const startedAt = h.state.opening.startedAt
    h.now += 300
    h.ok({ type: 'START_NOW' }, 'start-1')
    h.ok({ type: 'START_NOW' }, 'start-2') // 雙擊／連按 Space 產生的第二個指令
    expect(h.state.opening.playId).toBe(play)
    expect(h.state.opening.startedAt).toBe(startedAt)
    // 暫停、繼續、跳過、重播仍可用
    h.ok({ type: 'OPENING_PAUSE' })
    h.ok({ type: 'START_NOW' })
    expect(h.state.opening.status).toBe('paused')
    h.ok({ type: 'OPENING_PLAY' })
    h.ok({ type: 'OPENING_SKIP' })
    h.ok({ type: 'OPENING_REPLAY' })
    expect(h.state.opening.playId).toBeGreaterThan(play)
    h.goto('S03')
    expect(h.fail({ type: 'START_NOW' })).toContain('已開始')
  })
  it('緊急停止時不可立即開始', () => {
    const h = new Harness()
    h.ok({ type: 'EMERGENCY_STOP' })
    expect(h.fail({ type: 'START_NOW' })).toBeTruthy()
    expect(h.state.scene).toBe('S01')
  })
  it('延後 5 分鐘由權威狀態記錄，投影讀 standby.targetAt；只能在待機時延後', () => {
    const h = new Harness()
    h.ok({ type: 'STANDBY_DELAY', ms: 300_000 })
    h.ok({ type: 'STANDBY_DELAY', ms: 300_000 })
    const noon = new Date(h.now)
    noon.setHours(12, 0, 0, 0)
    expect(h.state.standby.targetAt).toBe(noon.getTime() + 600_000)
    expect(toPublic(h.state, EVENT_DATA).standby.targetAt).toBe(noon.getTime() + 600_000)
    h.ok({ type: 'STANDBY_RESET' })
    expect(h.state.standby.targetAt).toBeNull()
    h.goto('S03')
    expect(h.fail({ type: 'STANDBY_DELAY', ms: 300_000 })).toContain('待機')
  })
})

describe('Gate 2.1 名冊', () => {
  it('最多 15 人；名稱不可重複；有作答紀錄者不可刪除；不綁定椅號', () => {
    const h = new Harness()
    h.roster(...Array.from({ length: 15 }, (_, i) => `測試${String(i + 1).padStart(2, '0')}`))
    expect(h.fail({ type: 'ROSTER_ADD', name: '第十六人' })).toMatch(/15/)
    expect(h.fail({ type: 'ROSTER_RENAME', participantId: h.pid('測試02'), name: '測試01' })).toMatch(/已有|重複/)
    h.judge('zhuyin', 'M01', '測試01', false)
    expect(h.fail({ type: 'ROSTER_REMOVE', participantId: h.pid('測試01') })).toMatch(/紀錄/)
    h.ok({ type: 'ROSTER_REMOVE', participantId: h.pid('測試15') })
    h.ok({ type: 'ROSTER_ADD', name: '新同仁' })
    expect(JSON.stringify(h.state.roster)).not.toMatch(/seat/i)
    // 更名後排行榜與紀錄跟著穩定 id 走
    h.judge('zhuyin', 'S01', '測試02', true)
    h.ok({ type: 'ROSTER_RENAME', participantId: h.pid('測試02'), name: '小明' })
    expect(ranking(h.state, 'zhuyin')[0].name).toBe('小明')
  })
  it('暖身題不需名冊、不寫入排名；主賽必須選擇同仁', () => {
    const h = new Harness()
    h.roster('A')
    h.ok({ type: 'QA_SELECT', game: 'zhuyin', questionId: 'M01' })
    expect(h.fail({ type: 'QA_JUDGE', game: 'zhuyin', correct: true })).toMatch(/同仁/)
    expect(h.fail({ type: 'QA_JUDGE', game: 'zhuyin', correct: true, participantId: 'P-ghost' })).toMatch(/名冊|找不到/)
  })
})

describe('Gate 2.1 積分與排名', () => {
  function scored() {
    const h = new Harness()
    h.roster('甲', '乙', '丙', '丁', '戊')
    h.goto('S05')
    h.judge('zhuyin', 'M01', '甲', true) // 甲 1
    h.judge('zhuyin', 'S01', '乙', false) // 乙答錯：不扣分、本題不得再搶
    h.judge('zhuyin', 'S01', '丙', true) // 丙 1
    h.judge('zhuyin', 'N03', '甲', true) // 甲 3
    h.judge('zhuyin', 'M05', '丁', true) // 丁 3
    return h
  }
  it('答對得完整分數、答錯不扣分、同分同名次', () => {
    const rk = ranking(scored().state, 'zhuyin')
    expect(rk.map((r) => [r.rank, r.points])).toEqual([
      [1, 3],
      [1, 3],
      [3, 1],
    ])
    expect(rk.map((r) => r.name)).not.toContain('乙')
  })
  it('答錯者本題不得再搶；超時只停止倒數不判定；揭曉並跳過不計分', () => {
    const h = scored()
    h.ok({ type: 'QA_SELECT', game: 'zhuyin', questionId: 'S03' })
    h.ok({ type: 'TIMER_SET', durationMs: 20_000 })
    h.ok({ type: 'TIMER_START' })
    h.now += 25_000
    expect(h.state.attempts.filter((a) => a.questionId === 'S03')).toHaveLength(0)
    h.judge('zhuyin', 'S03', '乙', false)
    expect(h.fail({ type: 'QA_JUDGE', game: 'zhuyin', correct: true, participantId: h.pid('乙') })).toContain('答錯')
    h.ok({ type: 'QA_REVEAL', game: 'zhuyin' })
    h.ok({ type: 'QA_SKIP', game: 'zhuyin' })
    expect(ranking(h.state, 'zhuyin').reduce((a, r) => a + r.points, 0)).toBe(7)
  })
  it('重整（JSON 往返）與重播不重複計分；同題已得分後不可跳過', () => {
    const h = scored()
    const back = JSON.parse(JSON.stringify(h.state)) as EventState
    expect(ranking(back, 'zhuyin')).toEqual(ranking(h.state, 'zhuyin'))
    expect(validateSnapshot(back, EVENT_DATA)).toEqual([])
    h.ok({ type: 'QA_SELECT', game: 'zhuyin', questionId: 'M01' })
    expect(h.fail({ type: 'QA_JUDGE', game: 'zhuyin', correct: true, participantId: h.pid('戊') })).toContain('每題最多一位')
    expect(h.fail({ type: 'QA_SKIP', game: 'zhuyin' })).toBeTruthy()
  })
  it('結算前可更正得分：保留紀錄與原因，排行榜重算；需填原因', () => {
    const h = scored()
    const att = h.state.attempts.find((a) => a.questionId === 'M05')!
    expect(h.fail({ type: 'ATTEMPT_VOID', attemptId: att.attemptId, reason: '' })).toBeTruthy()
    h.ok({ type: 'ATTEMPT_VOID', attemptId: att.attemptId, reason: '主持人誤按' })
    expect(h.state.attempts.find((a) => a.attemptId === att.attemptId)!.voided).toBe(true)
    expect(ranking(h.state, 'zhuyin').map((r) => r.name)).not.toContain('丁')
    // 更正後該題可再由他人得分
    h.judge('zhuyin', 'M05', '戊', true)
    expect(ranking(h.state, 'zhuyin').find((r) => r.name === '戊')!.points).toBe(3)
    expect(buildCsv(h.state)).toContain('主持人誤按')
  })
  it('S05 與 S06 各自計分，不合併', () => {
    const h = scored()
    expect(ranking(h.state, 'quiz')).toEqual([])
    h.judge('quiz', 'Q01', '乙', true)
    expect(ranking(h.state, 'quiz').map((r) => r.name)).toEqual(['乙'])
    expect(ranking(h.state, 'zhuyin').map((r) => r.name)).not.toContain('乙')
  })
  it('主賽不發紅袋；排行榜只公開得分者、前 6 名，顯示完成題數', () => {
    const h = scored()
    expect(redIssued(h.state)).toBe(0)
    h.ok({ type: 'BOARD_SHOW', game: 'zhuyin', visible: true })
    const b = toPublic(h.state, EVENT_DATA).board.zhuyin!
    expect(b.rows.map((r) => r.name).sort()).toEqual(['丁', '丙', '甲'].sort())
    expect(b.planned).toBe(12)
    expect(b.done).toBe(4)
    expect(b.quota).toBe(3)
    // 不同場景不顯示
    h.goto('S06')
    expect(toPublic(h.state, EVENT_DATA).board.zhuyin).toBeNull()
  })
  it('答對時公開快照帶得分者、本題分數與累計（不含紅袋資訊）', () => {
    const h = scored()
    const q = toPublic(h.state, EVENT_DATA).qa.zhuyin!
    expect(q.scorer).toEqual({ name: '丁', points: 3, total: 3 })
    expect(JSON.stringify(q)).not.toMatch(/紅袋|amount|valueTwd/)
  })
})

describe('Gate 2.1 結算與同分決勝', () => {
  /** 甲 3、乙 2、丙 2、丁 2 → 甲確定，乙丙丁爭 2 名額 */
  function tied() {
    const h = new Harness()
    h.roster('甲', '乙', '丙', '丁', '戊')
    h.goto('S06')
    h.judge('quiz', 'Q05', '甲', true)
    h.judge('quiz', 'Q03', '乙', true)
    h.judge('quiz', 'Q09', '丙', true)
    h.judge('quiz', 'Q16', '丁', true)
    return h
  }
  it('同分跨越名額分界：列出受影響者與剩餘名額，未決定前不可確認發獎', () => {
    const h = tied()
    const st = h.settle('quiz')
    expect(st.secured.map((p) => h.state.roster.find((r) => r.participantId === p)!.name)).toEqual(['甲'])
    expect(st.tiebreak!.slots).toBe(2)
    expect(st.tiebreak!.candidates).toHaveLength(3)
    expect(h.fail({ type: 'CONTEST_CONFIRM', game: 'quiz', settlementId: st.settlementId })).toContain('決勝')
    expect(redIssued(h.state)).toBe(0)
    const b = toPublic(h.state, EVENT_DATA).board.quiz!
    expect(b.tie!.slots).toBe(2)
    expect(b.tie!.names.sort()).toEqual(['丁', '丙', '乙'].sort())
    expect(b.rows.filter((r) => r.tie)).toHaveLength(3)
  })
  it('決勝只能用未使用的備用題；只有符合資格者可答；答對取得名額；可連續多題；不改主賽積分', () => {
    const h = tied()
    h.settle('quiz')
    const before = ranking(h.state, 'quiz')
    expect(h.fail({ type: 'TIEBREAK_QUESTION', game: 'quiz', questionId: 'Q05' })).toMatch(/已出過|正式/)
    expect(h.fail({ type: 'TIEBREAK_QUESTION', game: 'quiz', questionId: 'Q01' })).toMatch(/正式/)
    h.ok({ type: 'TIEBREAK_QUESTION', game: 'quiz', questionId: 'Q02' })
    expect(h.fail({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('甲') })).toMatch(/資格|名單/)
    expect(h.fail({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('戊') })).toMatch(/資格|名單/)
    h.ok({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('乙') })
    // 第二題決勝：乙已取得名額，不可再答
    h.ok({ type: 'TIEBREAK_QUESTION', game: 'quiz', questionId: 'Q06' })
    expect(h.fail({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('乙') })).toMatch(/資格|名單/)
    h.ok({ type: 'QA_JUDGE', game: 'quiz', correct: false, participantId: h.pid('丙') })
    h.ok({ type: 'TIEBREAK_QUESTION', game: 'quiz', questionId: 'Q10' })
    h.ok({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('丁') })
    expect(h.fail({ type: 'TIEBREAK_QUESTION', game: 'quiz', questionId: 'Q12' })).toMatch(/已決定/)
    expect(ranking(h.state, 'quiz')).toEqual(before) // 主賽積分不變
    h.confirm('quiz')
    const winners = activeAwards(h.state).filter((a) => a.bucket === 'S06')
    expect(winners.map((a) => a.playerLabel).sort()).toEqual(['丁', '乙', '甲'].sort())
    expect(winners.filter((a) => a.meta.viaTiebreak).map((a) => a.playerLabel).sort()).toEqual(['丁', '乙'].sort())
    expect(h.state.attempts.filter((a) => a.kind === 'tiebreak')).toHaveLength(3)
    expect(validateSnapshot(h.state, EVENT_DATA)).toEqual([])
  })
  it('時間不足：公平抽籤先持久化、重整不變、確認後才寫入名額，再確認發獎（兩步）', () => {
    const h = tied()
    h.settle('quiz')
    h.randomInt = () => 0
    h.ok({ type: 'TIEBREAK_LOTTERY', game: 'quiz' })
    const lot = h.state.lotteries.at(-1)!
    expect(lot.purpose).toBe('contest-tie')
    expect(lot.winners).toHaveLength(2)
    const back = JSON.parse(JSON.stringify(h.state)) as EventState
    expect(back.lotteries.at(-1)!.winners).toEqual(lot.winners)
    expect(h.fail({ type: 'TIEBREAK_LOTTERY', game: 'quiz' })).toBeTruthy()
    expect(redIssued(h.state)).toBe(0)
    h.ok({ type: 'LOTTERY_CONFIRM', lotteryId: lot.lotteryId })
    h.ok({ type: 'LOTTERY_CONFIRM', lotteryId: lot.lotteryId })
    expect(redIssued(h.state)).toBe(0) // 抽籤確認只決定名額，發獎需再按「確認發獎」
    h.confirm('quiz')
    expect(bucketIssued(h.state, 'S06')).toBe(3)
  })
  it('取消結算可回到比賽繼續出題；有未確認抽籤時不可取消', () => {
    const h = tied()
    h.settle('quiz')
    h.ok({ type: 'TIEBREAK_LOTTERY', game: 'quiz' })
    expect(h.fail({ type: 'CONTEST_REOPEN', game: 'quiz' })).toMatch(/抽籤/)
    h.ok({ type: 'LOTTERY_CANCEL', lotteryId: h.state.lotteries.at(-1)!.lotteryId })
    h.ok({ type: 'CONTEST_REOPEN', game: 'quiz' })
    expect(h.state.contest.quiz.status).toBe('open')
    h.judge('quiz', 'Q04', '乙', true) // 乙 4 分
    const st = h.settle('quiz')
    expect(st.tiebreak!.candidates).toHaveLength(2)
    expect(st.tiebreak!.slots).toBe(1)
    expect(h.state.contest.quiz.settlements.filter((x) => x.status === 'cancelled')).toHaveLength(1)
  })
  it('有效得分者不足 3 人：剩餘名額進入加碼；全場紅袋 ≤ 9', () => {
    const h = new Harness()
    h.roster('甲')
    h.judge('zhuyin', 'M01', '甲', true)
    expect(contestReserved(h.state, EVENT_DATA)).toBe(6)
    h.settle('zhuyin')
    h.confirm('zhuyin')
    expect(bucketIssued(h.state, 'S05')).toBe(1)
    expect(contestReserved(h.state, EVENT_DATA)).toBe(3)
    // 全場 9 − 已發 1 − 搶答尚未結算保留 3 ＝ 5（注音未發的 2 份與 Bingo 未發名額都可由加碼補發）
    expect(makeupRemaining(h.state, EVENT_DATA)).toBe(5)
  })
  it('結算後不可再計分或更正主賽；撤銷依既有規則', () => {
    const h = tied()
    h.settle('quiz')
    expect(h.fail({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('戊') })).toBeTruthy()
    const att = h.state.attempts[0]
    expect(h.fail({ type: 'ATTEMPT_VOID', attemptId: att.attemptId, reason: 'x' })).toMatch(/結算/)
  })
  it('緊急停止不清除分數、題目、結算或抽籤結果', () => {
    const h = tied()
    h.settle('quiz')
    h.ok({ type: 'TIEBREAK_LOTTERY', game: 'quiz' })
    const snap = JSON.stringify({ a: h.state.attempts, c: h.state.contest, l: h.state.lotteries })
    h.ok({ type: 'EMERGENCY_STOP' })
    h.ok({ type: 'EMERGENCY_RESUME' })
    expect(JSON.stringify({ a: h.state.attempts, c: h.state.contest, l: h.state.lotteries })).toBe(snap)
  })
})

describe('Gate 2.1 遷移、匯出', () => {
  it('schemaVersion 1 快照升級為 2：補新欄位，不刪除既有紀錄', () => {
    const h = new Harness()
    h.goto('S04')
    h.draw()
    const v1 = structuredClone(h.state) as unknown as Record<string, unknown>
    v1.schemaVersion = 1
    delete v1.roster
    delete v1.attempts
    delete v1.contest
    delete v1.standby
    const m = migrateState(v1 as unknown as EventState, EVENT_DATA)
    expect(m.schemaVersion).toBe(2)
    expect(m.roster).toEqual([])
    expect(m.attempts).toEqual([])
    expect(m.contest.zhuyin.plan).toEqual(bank.rules.defaultOrder.zhuyin)
    expect(m.bingo.drawn).toEqual(h.state.bingo.drawn)
    expect(m.log).toEqual(h.state.log)
    expect(validateSnapshot(m, EVENT_DATA)).toEqual([])
  })
  it('CSV：含參賽者、兩關積分、名次、決勝、得獎；UTF-8 BOM', () => {
    const h = new Harness()
    h.roster('甲', '乙', '丙', '丁')
    h.judge('quiz', 'Q05', '甲', true)
    h.judge('quiz', 'Q03', '乙', true)
    h.judge('quiz', 'Q09', '丙', true)
    h.judge('quiz', 'Q16', '丁', true)
    h.judge('zhuyin', 'M01', '甲', true)
    h.settle('quiz')
    h.ok({ type: 'TIEBREAK_QUESTION', game: 'quiz', questionId: 'Q02' })
    h.ok({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('丙') })
    h.ok({ type: 'TIEBREAK_QUESTION', game: 'quiz', questionId: 'Q06' })
    h.ok({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('乙') })
    h.confirm('quiz')
    const csv = buildCsv(h.state)
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    for (const k of ['參賽者', '作答', '名次', '結算', '決勝', '紅袋', 'S05 注音積分戰', 'S06 知識搶答王']) expect(csv).toContain(k)
    expect(csv.split('\r\n').filter((l) => l.startsWith('"紅袋"'))).toHaveLength(3)
  })
})
