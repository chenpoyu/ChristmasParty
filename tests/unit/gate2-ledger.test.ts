import { describe, expect, it } from 'vitest'
import { completedLines, lineNumbers } from '@/core/bingo'
import { toPublic } from '@/core/publicView'
import { EVENT_DATA, validateSnapshot } from '@/core/runtime'
import { activeAwards, activeGreen, bucketIssued, makeupRemaining, ranking, redIssued } from '@/core/state'
import { Harness, card } from './helpers'

/**
 * 完整一場的獎品帳（Gate 2 建立，Gate 2.1 依新規格更新）。
 * Gate 2.1：紅袋 9 份（1000×1、500×1、300×1、200×6）、綠袋 15 份；注音／搶答改為積分前三名。
 * Bingo 3 → 注音積分前 3 → 搶答只有 2 人得分（發 2、留 1）→ 加碼公平抽籤 1 ＝ 紅袋 9（含千元）；綠袋 15 人全領。
 */
const SEATS = EVENT_DATA.config.prizes.green.seatLabels

function completeRow(h: Harness, cardId: string, row = 0) {
  if (h.state.bingo.paused) h.ok({ type: 'BINGO_PAUSE', on: false })
  const drawn = new Set(h.state.bingo.drawn.map((d) => d.number))
  for (const n of card(cardId).grid[row]) if (!drawn.has(n)) h.drawSpecific(n)
}
function bingoAward(h: Harness, cardId: string, label: string) {
  h.ok({ type: 'BINGO_CHECK', cardId, playerLabel: label })
  const ck = h.state.bingo.checks.at(-1)!
  expect(ck.status).toBe('valid')
  h.ok({ type: 'BINGO_AWARD', checkId: ck.checkId })
}
function score(h: Harness, game: 'zhuyin' | 'quiz', qid: string, name: string) {
  h.judge(game, qid, name, true)
  h.ok({ type: 'QA_REVEAL', game })
}

function runFullEvent() {
  const h = new Harness()
  h.roster('小明', '小華', '小美', '小安', '阿傑', '小玲')
  // ---- S04 Bingo：3 位得主；同一人換卡、同一張卡換人都被拒
  h.goto('S04')
  completeRow(h, '01')
  bingoAward(h, '01', '小明')
  completeRow(h, '02')
  bingoAward(h, '02', '小華')

  completeRow(h, '04')
  h.ok({ type: 'BINGO_CHECK', cardId: '04', playerLabel: '小明' }) // 同一人換卡
  const dupPerson = h.state.bingo.checks.at(-1)!
  expect(dupPerson.status).toBe('invalid')
  expect(h.fail({ type: 'BINGO_AWARD', checkId: dupPerson.checkId })).toMatch(/有效|已得過 Bingo/)
  h.ok({ type: 'BINGO_CHECK', cardId: '01', playerLabel: '阿傑' }) // 同一張卡換人
  const dupCard = h.state.bingo.checks.at(-1)!
  expect(dupCard.status).toBe('invalid')
  expect(h.fail({ type: 'BINGO_AWARD', checkId: dupCard.checkId })).toMatch(/有效|已得過 Bingo/)

  completeRow(h, '03')
  bingoAward(h, '03', '小美')
  // 第 4 位：名額已滿
  completeRow(h, '05')
  h.ok({ type: 'BINGO_CHECK', cardId: '05', playerLabel: '阿傑' })
  expect(h.fail({ type: 'BINGO_AWARD', checkId: h.state.bingo.checks.at(-1)!.checkId })).toMatch(/已滿|配額/)

  // ---- S05 注音積分戰：小明 1+2=3、小安 3、小華 2、阿傑 1 → 前三名 小明、小安、小華；小明跨遊戲再得獎允許
  h.goto('S05')
  score(h, 'zhuyin', 'M01', '小明')
  score(h, 'zhuyin', 'S03', '小明')
  score(h, 'zhuyin', 'N05', '小安')
  score(h, 'zhuyin', 'M03', '小華')
  score(h, 'zhuyin', 'S01', '阿傑')
  expect(h.fail({ type: 'QA_JUDGE', game: 'zhuyin', correct: true, participantId: h.pid('小玲') })).toContain('每題最多一位')
  expect(h.state.awards.filter((a) => a.bucket === 'S05')).toHaveLength(0) // 主賽期間不發紅袋
  h.settle('zhuyin')
  h.confirm('zhuyin')
  expect(h.fail({ type: 'QA_JUDGE', game: 'zhuyin', correct: true, participantId: h.pid('阿傑') })).toMatch(/已結算|每題/)

  // ---- S06 知識搶答王：積分由 0 開始；只有 2 人得分（發 2、留 1）；小明第三次跨遊戲得獎
  h.goto('S06')
  expect(ranking(h.state, 'quiz')).toEqual([])
  score(h, 'quiz', 'Q01', '小明')
  score(h, 'quiz', 'Q03', '阿傑')
  h.settle('quiz')
  h.confirm('quiz')

  // ---- 加碼：兩關都結算後，剩 1 份以公平抽籤補發
  h.ok({ type: 'MAKEUP_SET', enabled: true })
  expect(makeupRemaining(h.state, EVENT_DATA)).toBe(1)
  h.ok({ type: 'MAKEUP_LOTTERY', labels: ['小玲', '大雄', '靜香', '阿德'], slots: 1 })
  const lot = h.state.lotteries.at(-1)!
  h.ok({ type: 'LOTTERY_CONFIRM', lotteryId: lot.lotteryId })
  // 第 10 份：全場上限
  expect(h.fail({ type: 'MAKEUP_LOTTERY', labels: ['甲', '乙'], slots: 1 })).toMatch(/上限|不足/)

  // ---- S07 綠袋：15 人全領；同座位、同一人重複皆被拒
  h.goto('S07')
  for (const p of ['suspense', 'santa', 'reveal', 'claiming'] as const) h.ok({ type: 'MYSTERY_PHASE', phase: p })
  SEATS.slice(0, 14).forEach((seat, i) => h.ok({ type: 'GREEN_CLAIM', seat, playerLabel: `P${i + 1}` }))
  expect(h.fail({ type: 'GREEN_CLAIM', seat: SEATS[0], playerLabel: 'X' })).toContain('已領取')
  expect(h.fail({ type: 'GREEN_CLAIM', seat: SEATS[14], playerLabel: 'P1' })).toContain('已領過綠袋')
  h.ok({ type: 'GREEN_CLAIM', seat: SEATS[14], playerLabel: 'P15' })
  expect(h.fail({ type: 'GREEN_CLAIM', seat: SEATS[3], playerLabel: 'P99' })).toMatch(/已領取|全數發出/)

  // ---- S08 千元：從已發出的紅袋中確認實際得主後才慶祝
  h.goto('S08')
  expect(h.fail({ type: 'GRAND_CELEBRATE' })).toContain('尚未確認')
  const grandAward = activeAwards(h.state).find((a) => a.playerLabel === '小安')!
  h.ok({ type: 'GRAND_CONFIRM', awardId: grandAward.awardId, displayName: '小安' })
  h.ok({ type: 'GRAND_CELEBRATE' })
  expect(h.fail({ type: 'AWARD_REVOKE', awardId: grandAward.awardId, reason: 'returned' })).toContain('千元大獎')
  return h
}

describe('整場獎品帳（Gate 2.1：紅袋 9、綠袋 15）', () => {
  it('紅袋 9 份（S04 3／S05 3／S06 2／加碼 1）含千元，綠袋 15 人全領，共 24 份', () => {
    const h = runFullEvent()
    const s = h.state
    expect(redIssued(s)).toBe(9)
    expect(bucketIssued(s, 'S04')).toBe(3)
    expect(bucketIssued(s, 'S05')).toBe(3)
    expect(bucketIssued(s, 'S06')).toBe(2)
    expect(bucketIssued(s, 'MAKEUP')).toBe(1)
    expect(redIssued(s) + activeGreen(s).length).toBe(24)
    expect(activeAwards(s).filter((a) => a.bucket === 'S05').map((a) => a.playerLabel).sort()).toEqual(['小安', '小明', '小華'].sort())
    expect(s.grand.awardId).not.toBeNull()
    expect(activeAwards(s).some((a) => a.awardId === s.grand.awardId)).toBe(true)
    const green = activeGreen(s)
    expect(green).toHaveLength(15)
    expect(new Set(green.map((g) => g.seat)).size).toBe(15)
    expect(new Set(green.map((g) => g.playerLabel)).size).toBe(15)
    expect(validateSnapshot(s, EVENT_DATA)).toEqual([])
  })

  it('同一人可跨遊戲重複得獎，但 Bingo 只能一次', () => {
    const s = runFullEvent().state
    const ming = activeAwards(s).filter((a) => a.playerLabel === '小明')
    expect(ming.map((a) => a.bucket).sort()).toEqual(['S04', 'S05', 'S06'])
    const bingo = activeAwards(s).filter((a) => a.refType === 'card')
    expect(bingo).toHaveLength(3)
    expect(new Set(bingo.map((a) => a.playerLabel)).size).toBe(3)
    expect(new Set(bingo.map((a) => a.refId)).size).toBe(3)
    // 每個 Bingo 得獎都附有可驗證的連線號碼
    for (const a of bingo) {
      const lines = a.meta.lineNumbers!
      expect(lines.length).toBeGreaterThan(0)
      const drawn = new Set(s.bingo.drawn.map((d) => d.number))
      expect(lines.every((l) => l.every((n) => drawn.has(n)))).toBe(true)
      expect(completedLines(card(a.refId), drawn).some((l) => lineNumbers(card(a.refId), l).join() === lines[0].join())).toBe(true)
    }
  })

  it('重送同一指令（同 id）不會重複計分或發獎', () => {
    const h = new Harness()
    h.roster('小明')
    h.goto('S05')
    h.judge('zhuyin', 'M01', '小明', true, 'same-id')
    h.ok({ type: 'QA_JUDGE', game: 'zhuyin', correct: true, participantId: h.pid('小明') }, 'same-id')
    expect(h.state.attempts).toHaveLength(1)
    h.ok({ type: 'CONTEST_SETTLE', game: 'zhuyin' })
    const st = h.state.contest.zhuyin.settlements[0]
    h.ok({ type: 'CONTEST_CONFIRM', game: 'zhuyin', settlementId: st.settlementId }, 'confirm-id')
    const before = h.state.awards.length
    h.ok({ type: 'CONTEST_CONFIRM', game: 'zhuyin', settlementId: st.settlementId }, 'confirm-id')
    h.ok({ type: 'CONTEST_CONFIRM', game: 'zhuyin', settlementId: st.settlementId })
    expect(h.state.awards.length).toBe(before)
    h.settle('quiz')
    h.confirm('quiz')
    // 確認抽籤重送也不重複
    h.ok({ type: 'MAKEUP_SET', enabled: true })
    h.ok({ type: 'MAKEUP_LOTTERY', labels: ['甲', '乙', '丙'], slots: 2 })
    const lot = h.state.lotteries.at(-1)!
    h.ok({ type: 'LOTTERY_CONFIRM', lotteryId: lot.lotteryId })
    h.ok({ type: 'LOTTERY_CONFIRM', lotteryId: lot.lotteryId })
    expect(activeAwards(h.state).filter((a) => a.bucket === 'MAKEUP')).toHaveLength(2)
  })

  it('JSON 往返後內容與公開快照不變，且通過驗證', () => {
    const s = runFullEvent().state
    const back = JSON.parse(JSON.stringify(s))
    expect(back).toEqual(s)
    expect(validateSnapshot(back, EVENT_DATA)).toEqual([])
    expect(toPublic(back, EVENT_DATA)).toEqual(toPublic(s, EVENT_DATA))
  })

  it('緊急停止暫停抽號時，公開快照標示原因為 emergency（投影不顯示「核對中」）', () => {
    const h = new Harness()
    h.goto('S04')
    h.draw()
    h.ok({ type: 'EMERGENCY_STOP' })
    h.ok({ type: 'EMERGENCY_RESUME' })
    expect(toPublic(h.state, EVENT_DATA).bingo.pauseReason).toBe('emergency')
    expect(h.fail({ type: 'BINGO_DRAW' })).toContain('緊急停止後')
    h.ok({ type: 'BINGO_PAUSE', on: false })
    expect(toPublic(h.state, EVENT_DATA).bingo.pauseReason).toBeNull()
    h.ok({ type: 'BINGO_CHECK', cardId: '01', playerLabel: '小明' })
    expect(toPublic(h.state, EVENT_DATA).bingo.pauseReason).toBe('check')
  })

  it('竄改過的快照（紅袋超過 9 份）會被拒', () => {
    const s = structuredClone(runFullEvent().state)
    s.awards.push({ ...s.awards[0], awardId: 'AW-forged', refId: 'Q09' })
    expect(validateSnapshot(s, EVENT_DATA).join()).toMatch(/上限|超過/)
  })
})
