import { describe, expect, it } from 'vitest'
import { LINE_IDS, completedLines, lineNumbers } from '@/core/bingo'
import { toPublic } from '@/core/publicView'
import { applyCommand } from '@/core/reducer'
import { DATA_ERRORS, EVENT_DATA, checksum, secureRandomInt, validateSnapshot } from '@/core/runtime'
import { activeAwards, bucketIssued, makeupRemaining, ranking, redIssued, timerRemaining } from '@/core/state'
import { Harness, card } from './helpers'

describe('資料檔', () => {
  it('event config、卡組、題庫皆通過驗證', () => {
    expect(DATA_ERRORS).toEqual([])
  })
  it('15 張卡：5×5、25 個不重複、1–50、無免費格，卡號 01–15', () => {
    const cards = EVENT_DATA.cardSet.cards
    expect(cards.map((c) => c.cardId)).toEqual(Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0')))
    for (const c of cards) {
      const flat = c.grid.flat()
      expect(flat).toHaveLength(25)
      expect(new Set(flat).size).toBe(25)
      expect(flat.every((n) => n >= 1 && n <= 50)).toBe(true)
    }
    expect(EVENT_DATA.cardSet.freeCenter).toBe(false)
  })
  it('卡 01 與 PDF 首列一致（抽樣錨點）', () => {
    expect(card('01').grid[0]).toEqual([1, 37, 49, 48, 32])
    expect(card('15').grid[4]).toEqual([18, 7, 25, 16, 33])
  })
})

describe('連線判定（15 張卡 × 12 條線）', () => {
  it('每條線 5 格全中即成立；只中 4 格不成立', () => {
    for (const c of EVENT_DATA.cardSet.cards) {
      for (const line of LINE_IDS) {
        const nums = lineNumbers(c, line)
        expect(completedLines(c, nums)).toContain(line)
        for (let skip = 0; skip < 5; skip++) {
          const four = nums.filter((_, i) => i !== skip)
          expect(completedLines(c, four)).not.toContain(line)
        }
      }
    }
  })
  it('中央格不是免費格', () => {
    const c = card('01')
    const row3 = lineNumbers(c, 'R3').filter((_, i) => i !== 2)
    expect(completedLines(c, row3)).toEqual([])
  })
})

describe('Bingo 抽號', () => {
  it('完整抽 50 球：1–50 各一次，第 51 次拒絕（重複 100 場）', () => {
    for (let t = 0; t < 100; t++) {
      const h = new Harness()
      h.goto('S04')
      const seen: number[] = []
      for (let i = 0; i < 50; i++) seen.push(h.draw())
      expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1))
      expect(h.fail({ type: 'BINGO_DRAW' })).toContain('全部抽完')
    }
  })
  it('待揭曉時再抽拒絕；揭曉重複送出不改變；相同 commandId 不重複執行', () => {
    const h = new Harness()
    h.goto('S04')
    h.ok({ type: 'BINGO_DRAW' }, 'same-cmd')
    const rev = h.state.revision
    h.ok({ type: 'BINGO_DRAW' }, 'same-cmd') // 重複 id
    expect(h.state.revision).toBe(rev)
    expect(h.fail({ type: 'BINGO_DRAW' })).toContain('尚未揭曉')
    const p = h.state.bingo.pending!
    h.ok({ type: 'BINGO_REVEAL', drawId: p.drawId })
    h.ok({ type: 'BINGO_REVEAL', drawId: p.drawId })
    expect(h.state.bingo.drawn).toHaveLength(1)
    expect(h.state.bingo.drawn[0].number).toBe(p.number)
  })
  it('只能在 S04 抽號', () => {
    const h = new Harness()
    expect(h.fail({ type: 'BINGO_DRAW' })).toContain('Bingo 場景')
  })
  it('快速模式只縮短動畫，不改抽號池', () => {
    const h = new Harness()
    h.goto('S04')
    h.ok({ type: 'BINGO_FAST', on: true })
    h.ok({ type: 'BINGO_DRAW' })
    expect(h.state.bingo.pending!.rollMs).toBeLessThan(1800)
  })
  it('手動備用叫號：拒絕重複與範圍外數字', () => {
    const h = new Harness()
    h.goto('S04')
    h.ok({ type: 'BINGO_MANUAL', number: 7 })
    expect(h.fail({ type: 'BINGO_MANUAL', number: 7 })).toContain('已經抽過')
    expect(h.fail({ type: 'BINGO_MANUAL', number: 51 })).toBeTruthy()
  })
  it('安全亂數大致均勻（50 選 1，50,000 次，每格在 ±15% 內）', () => {
    const counts = new Array(50).fill(0)
    for (let i = 0; i < 50_000; i++) counts[secureRandomInt(50)]++
    for (const c of counts) expect(Math.abs(c - 1000)).toBeLessThan(150)
  })
})

/** 讓某張卡的第一橫列成立 */
function completeRow(h: Harness, cardId: string, line: 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'C1' | 'D1' = 'R1') {
  for (const n of lineNumbers(card(cardId), line)) {
    if (!h.state.bingo.drawn.some((d) => d.number === n)) h.drawSpecific(n)
  }
}

describe('Bingo 核對與得獎', () => {
  it('只用已公布號碼核對：待揭曉的號碼不算', () => {
    const h = new Harness()
    h.goto('S04')
    const nums = lineNumbers(card('01'), 'R1')
    nums.slice(0, 4).forEach((n) => h.drawSpecific(n))
    // 第 5 個號碼抽出但未揭曉
    const used = new Set(h.state.bingo.drawn.map((d) => d.number))
    const remaining = Array.from({ length: 50 }, (_, i) => i + 1).filter((n) => !used.has(n))
    h.randomInt = () => remaining.indexOf(nums[4])
    h.ok({ type: 'BINGO_DRAW' })
    expect(h.state.bingo.pending!.number).toBe(nums[4])
    h.ok({ type: 'BINGO_CHECK', cardId: '01', playerLabel: '小明' })
    expect(h.state.bingo.checks.at(-1)!.status).toBe('invalid')
  })
  it('核對成立會自動暫停抽號；3 位不同得主後第 4 位拒絕', () => {
    const h = new Harness()
    h.goto('S04')
    const names = ['甲', '乙', '丙', '丁']
    const cards = ['01', '02', '03', '04']
    for (let i = 0; i < 4; i++) {
      completeRow(h, cards[i])
      h.ok({ type: 'BINGO_CHECK', cardId: cards[i], playerLabel: names[i] })
      expect(h.state.bingo.paused).toBe(true)
      const ck = h.state.bingo.checks.at(-1)!
      if (i < 3) {
        if (ck.status === 'valid') h.ok({ type: 'BINGO_AWARD', checkId: ck.checkId })
      } else {
        expect(h.fail({ type: 'BINGO_AWARD', checkId: ck.checkId })).toBeTruthy()
      }
      h.ok({ type: 'BINGO_PAUSE', on: false })
    }
    expect(bucketIssued(h.state, 'S04')).toBe(3)
  })
  it('同卡不可重領；同一人換卡不可重領', () => {
    const h = new Harness()
    h.goto('S04')
    completeRow(h, '01')
    h.ok({ type: 'BINGO_CHECK', cardId: '01', playerLabel: '小明' })
    h.ok({ type: 'BINGO_AWARD', checkId: h.state.bingo.checks.at(-1)!.checkId })
    h.ok({ type: 'BINGO_PAUSE', on: false })
    h.ok({ type: 'BINGO_CHECK', cardId: '01', playerLabel: '小華' })
    expect(h.state.bingo.checks.at(-1)!.reason).toContain('已得過')
    h.ok({ type: 'BINGO_PAUSE', on: false })
    completeRow(h, '05')
    h.ok({ type: 'BINGO_CHECK', cardId: '05', playerLabel: ' 小明 ' })
    expect(h.state.bingo.checks.at(-1)!.status).toBe('invalid')
    expect(h.state.bingo.checks.at(-1)!.reason).toContain('換卡')
  })
  it('誤喊（線不成立）不扣袋、號碼集合不變', () => {
    const h = new Harness()
    h.goto('S04')
    h.draw()
    const before = h.state.bingo.drawn.map((d) => d.number)
    h.ok({ type: 'BINGO_CHECK', cardId: '09', playerLabel: '誤喊' })
    expect(h.state.bingo.checks.at(-1)!.status).toBe('invalid')
    expect(h.state.bingo.drawn.map((d) => d.number)).toEqual(before)
    expect(redIssued(h.state)).toBe(0)
  })
})

describe('Bingo 同輪超額公平抽籤', () => {
  function setupTie(h: Harness, labels: string[], cards: string[]) {
    // 先讓所有候選卡差一格，再一球同時成立：選一條含共同號碼的線較難，改為依序補齊後在同一個 drawCount 核對
    h.goto('S04')
    for (const c of cards) completeRow(h, c)
    cards.forEach((c, i) => h.ok({ type: 'BINGO_CHECK', cardId: c, playerLabel: labels[i] }))
    return h.state.bingo.checks.filter((c) => c.status === 'valid').map((c) => c.checkId)
  }
  it('同輪 4 人、剩 3 名額：直接登記拒絕，必須抽籤；抽籤結果持久化且確認冪等', () => {
    const h = new Harness()
    const ids = setupTie(h, ['A', 'B', 'C', 'D'], ['01', '02', '03', '04'])
    expect(ids).toHaveLength(4)
    expect(h.fail({ type: 'BINGO_AWARD', checkId: ids[0] })).toContain('公平抽籤')
    h.ok({ type: 'BINGO_TIE_LOTTERY', checkIds: ids })
    const lot = h.state.lotteries.at(-1)!
    expect(lot.winners).toHaveLength(3)
    expect(new Set(lot.winners).size).toBe(3)
    // 「重新整理」= 以相同 state 再讀一次，結果不變
    const json = JSON.parse(JSON.stringify(h.state))
    expect(json.lotteries.at(-1).winners).toEqual(lot.winners)
    expect(h.fail({ type: 'BINGO_DRAW' })).toBeTruthy()
    h.ok({ type: 'LOTTERY_CONFIRM', lotteryId: lot.lotteryId })
    h.ok({ type: 'LOTTERY_CONFIRM', lotteryId: lot.lotteryId })
    expect(bucketIssued(h.state, 'S04')).toBe(3)
    expect(activeAwards(h.state).map((a) => a.meta.checkId).sort()).toEqual([...lot.winners].sort())
  })
  it('候選人數未超過名額時拒絕抽籤', () => {
    const h = new Harness()
    const ids = setupTie(h, ['A', 'B'], ['01', '02'])
    expect(h.fail({ type: 'BINGO_TIE_LOTTERY', checkIds: ids })).toContain('不需抽籤')
  })
  it('抽籤公平性：3 取 1，3000 次各約 1/3', () => {
    const counts: Record<string, number> = {}
    const base = new Harness()
    base.goto('S04')
    completeRow(base, '01')
    base.ok({ type: 'BINGO_CHECK', cardId: '01', playerLabel: 'W1' })
    base.ok({ type: 'BINGO_AWARD', checkId: base.state.bingo.checks.at(-1)!.checkId })
    base.ok({ type: 'BINGO_PAUSE', on: false })
    completeRow(base, '02')
    base.ok({ type: 'BINGO_CHECK', cardId: '02', playerLabel: 'W2' })
    base.ok({ type: 'BINGO_AWARD', checkId: base.state.bingo.checks.at(-1)!.checkId })
    base.ok({ type: 'BINGO_PAUSE', on: false })
    for (const c of ['03', '04', '05']) completeRow(base, c)
    for (const [i, c] of ['03', '04', '05'].entries()) base.ok({ type: 'BINGO_CHECK', cardId: c, playerLabel: `X${i}` })
    const ids = base.state.bingo.checks.filter((c) => c.status === 'valid').map((c) => c.checkId)
    expect(ids).toHaveLength(3)
    const snapshot = base.state
    for (let t = 0; t < 3000; t++) {
      base.state = snapshot
      base.ok({ type: 'BINGO_TIE_LOTTERY', checkIds: ids })
      const w = base.state.lotteries.at(-1)!.winners[0]
      counts[w] = (counts[w] ?? 0) + 1
    }
    for (const id of ids) expect(Math.abs((counts[id] ?? 0) - 1000)).toBeLessThan(120)
  })
})

describe('撤銷抽號', () => {
  it('最後一球屬於已確認得獎線時不可撤銷', () => {
    const h = new Harness()
    h.goto('S04')
    completeRow(h, '01')
    h.ok({ type: 'BINGO_CHECK', cardId: '01', playerLabel: 'A' })
    h.ok({ type: 'BINGO_AWARD', checkId: h.state.bingo.checks.at(-1)!.checkId })
    expect(h.fail({ type: 'BINGO_UNDO_LAST', confirmCorrected: true })).toContain('得獎線')
  })
  it('一般誤抽可在確認後撤銷，紀錄保留', () => {
    const h = new Harness()
    h.goto('S04')
    const n = h.draw()
    expect(h.fail({ type: 'BINGO_UNDO_LAST', confirmCorrected: false })).toBeTruthy()
    h.ok({ type: 'BINGO_UNDO_LAST', confirmCorrected: true })
    expect(h.state.bingo.drawn).toHaveLength(0)
    expect(h.state.bingo.undone[0].number).toBe(n)
  })
})

// Gate 2.1：注音／搶答由「單題直接發紅袋」改為「多題累積積分＋結算發獎」。
// 以下測試改寫自 Gate 1 版本（舊題號 Z0x／舊 QA_AWARD 規則已不存在），保留原本的斷言目的：
// 暖身不發獎、不可出題的題目被擋、每題最多一位、各關名額上限、重複操作不重複、答錯者記錄。
describe('注音與搶答（積分制）', () => {
  it('暖身題不計分不發獎；needsReview 題不可選', () => {
    const h = new Harness()
    h.roster('A')
    h.goto('S05')
    h.judge('zhuyin', 'W00', 'A', true)
    expect(h.state.attempts.at(-1)!.kind).toBe('warmup')
    expect(h.state.attempts.at(-1)!.points).toBe(0)
    expect(ranking(h.state, 'zhuyin')).toEqual([])
    expect(h.fail({ type: 'QA_AWARD', game: 'zhuyin', playerLabel: 'A' })).toMatch(/積分結算|暖身/)
    // 以標記 needsReview 的資料副本驗證：不可出題、不可列入出題順序
    const data = structuredClone(EVENT_DATA)
    data.bank.quiz.find((q) => q.id === 'Q02')!.needsReview = true
    const h2 = new Harness('rehearsal', data)
    h2.goto('S06')
    expect(h2.fail({ type: 'QA_SELECT', game: 'quiz', questionId: 'Q02' })).toContain('needsReview')
    expect(h2.fail({ type: 'CONTEST_PLAN', game: 'quiz', plan: ['Q01', 'Q02'] })).toContain('不可出題')
  })
  it('每題最多一位得分者；S05、S06 各最多 3 份；同一人可跨題累積', () => {
    const h = new Harness()
    h.roster('同一人', '別人', '丙', '丁')
    h.goto('S05')
    h.judge('zhuyin', 'M01', '同一人', true)
    expect(h.fail({ type: 'QA_JUDGE', game: 'zhuyin', correct: true, participantId: h.pid('別人') })).toContain('每題最多一位')
    h.judge('zhuyin', 'S01', '同一人', true)
    h.judge('zhuyin', 'S03', '別人', true)
    h.judge('zhuyin', 'N03', '丙', true)
    h.judge('zhuyin', 'M02', '丁', true)
    const rk = ranking(h.state, 'zhuyin')
    expect(rk.filter((r) => r.rank === 1).map((r) => r.name).sort()).toEqual(['丙', '別人', '同一人'].sort())
    expect(rk.find((r) => r.name === '同一人')!.points).toBe(2)
    expect(rk.at(-1)).toEqual(expect.objectContaining({ name: '丁', points: 1, rank: 4 }))
    // 三人同 2 分、名額 3 → 全部直接得獎（同分不影響名額不需決勝），第 4 名不得獎
    const st = h.settle('zhuyin')
    expect(st.tiebreak).toBeNull()
    h.confirm('zhuyin')
    expect(bucketIssued(h.state, 'S05')).toBe(3)
    expect(activeAwards(h.state).map((a) => a.playerLabel)).not.toContain('丁')
    h.goto('S06')
    // 搶答積分由 0 開始，與注音分開：同一人 3、別人 2、丙 2、丁 1 → 前三名不含丁
    for (const [q, n] of [['Q05', '同一人'], ['Q03', '別人'], ['Q04', '丙'], ['Q01', '丁']] as const) h.judge('quiz', q, n, true)
    h.settle('quiz')
    h.confirm('quiz')
    expect(bucketIssued(h.state, 'S06')).toBe(3)
    expect(bucketIssued(h.state, 'S05')).toBe(3)
    expect(activeAwards(h.state).filter((a) => a.playerLabel === '同一人').map((a) => a.bucket).sort()).toEqual(['S05', 'S06'])
  })
  it('重新選同一題、重複 commandId、重複結算都不會重複計分或發獎', () => {
    const h = new Harness()
    h.roster('A', 'B')
    h.judge('quiz', 'Q01', 'A', true, 'same-id')
    h.ok({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('A') }, 'same-id')
    h.ok({ type: 'QA_SELECT', game: 'quiz', questionId: 'Q01' })
    expect(h.fail({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('B') })).toContain('每題最多一位')
    expect(ranking(h.state, 'quiz')).toEqual([expect.objectContaining({ name: 'A', points: 1 })])
    h.ok({ type: 'CONTEST_SETTLE', game: 'quiz' })
    h.ok({ type: 'CONTEST_SETTLE', game: 'quiz' })
    expect(h.state.contest.quiz.settlements).toHaveLength(1)
    h.confirm('quiz')
    const st = h.state.contest.quiz.settlements[0]
    h.ok({ type: 'CONTEST_CONFIRM', game: 'quiz', settlementId: st.settlementId })
    expect(redIssued(h.state)).toBe(1)
  })
  it('答錯記錄選項；答錯者本題不得再搶，其他人可繼續；開放題不可鎖定選項', () => {
    const h = new Harness()
    h.roster('A', 'B')
    h.ok({ type: 'QA_SELECT', game: 'quiz', questionId: 'Q01' })
    h.ok({ type: 'QA_LOCK', game: 'quiz', key: 'A', participantId: h.pid('A') })
    h.ok({ type: 'QA_JUDGE', game: 'quiz', correct: false, participantId: h.pid('A') })
    expect(h.state.qa.quiz.wrongKeys).toEqual(['A'])
    expect(h.fail({ type: 'QA_LOCK', game: 'quiz', key: 'C', participantId: h.pid('A') })).toContain('答錯')
    expect(h.fail({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('A') })).toContain('答錯')
    h.ok({ type: 'QA_LOCK', game: 'quiz', key: 'B', participantId: h.pid('B') })
    h.ok({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('B') })
    expect(ranking(h.state, 'quiz')).toEqual([expect.objectContaining({ name: 'B', points: 1 })])
    // 開放題（目前題庫沒有，用資料副本驗證規則仍有效）
    const data = structuredClone(EVENT_DATA)
    Object.assign(data.bank.quiz.find((q) => q.id === 'Q02')!, { type: 'open', options: undefined, acceptedAnswers: ['小丑魚'] })
    const h2 = new Harness('rehearsal', data)
    h2.ok({ type: 'QA_SELECT', game: 'quiz', questionId: 'Q02' })
    expect(h2.fail({ type: 'QA_LOCK', game: 'quiz', key: 'A' })).toBeTruthy()
  })
})

describe('加碼補發與全場上限', () => {
  it('未發名額保留給加碼；積分關卡結算前加碼不得動用；全場不超過 9', () => {
    const h = new Harness()
    h.roster('A', 'B', 'C', 'Z1', 'Z2', 'Z3', 'Q1', 'Q2', 'Q3', 'M')
    // Bingo 只發 2、注音 3、搶答 3 → 8 份，加碼剩 1
    h.goto('S04')
    for (const [c, n] of [
      ['01', 'A'],
      ['02', 'B'],
    ]) {
      completeRow(h, c)
      h.ok({ type: 'BINGO_CHECK', cardId: c, playerLabel: n })
      h.ok({ type: 'BINGO_AWARD', checkId: h.state.bingo.checks.at(-1)!.checkId })
      h.ok({ type: 'BINGO_PAUSE', on: false })
    }
    h.ok({ type: 'MAKEUP_SET', enabled: true })
    // S05、S06 尚未結算：各保留 3 份，Bingo 剩 1 份可加碼
    expect(makeupRemaining(h.state, EVENT_DATA)).toBe(1)
    h.ok({ type: 'MAKEUP_SET', enabled: false })
    for (const [q, n] of [['M01', 'Z1'], ['S01', 'Z2'], ['N01', 'Z3']] as const) h.judge('zhuyin', q, n, true)
    h.settle('zhuyin')
    h.confirm('zhuyin')
    for (const [q, n] of [['Q01', 'Q1'], ['Q07', 'Q2'], ['Q14', 'Q3']] as const) h.judge('quiz', q, n, true)
    h.settle('quiz')
    h.confirm('quiz')
    expect(redIssued(h.state)).toBe(8)
    expect(makeupRemaining(h.state, EVENT_DATA)).toBe(1)
    h.ok({ type: 'QA_SELECT', game: 'quiz', questionId: 'Q02' })
    expect(h.fail({ type: 'QA_AWARD', game: 'quiz', playerLabel: 'M' })).toContain('加碼')
    h.ok({ type: 'MAKEUP_SET', enabled: true })
    expect(h.fail({ type: 'MAKEUP_LOTTERY', labels: ['a', 'b', 'c'], slots: 2 })).toMatch(/上限|不足/)
    h.ok({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('M') })
    expect(h.state.attempts.at(-1)!.kind).toBe('makeup')
    expect(ranking(h.state, 'quiz').find((r) => r.name === 'M')).toBeUndefined()
    h.ok({ type: 'QA_AWARD', game: 'quiz', playerLabel: 'M', participantId: h.pid('M') })
    expect(activeAwards(h.state).at(-1)!.bucket).toBe('MAKEUP')
    expect(redIssued(h.state)).toBe(9)
    h.ok({ type: 'QA_SELECT', game: 'quiz', questionId: 'Q06' })
    expect(h.fail({ type: 'QA_AWARD', game: 'quiz', playerLabel: 'N' })).toContain('全場上限')
    expect(h.fail({ type: 'MAKEUP_LOTTERY', labels: ['a', 'b'], slots: 1 })).toBeTruthy()
  })
  it('加碼抽籤：結果固定、確認後才發獎、取消保留紀錄', () => {
    const h = new Harness()
    // 兩個積分關卡都以 0 人結算，釋出保留名額
    h.settle('zhuyin')
    h.confirm('zhuyin')
    h.settle('quiz')
    h.confirm('quiz')
    h.ok({ type: 'MAKEUP_SET', enabled: true })
    h.ok({ type: 'MAKEUP_LOTTERY', labels: ['甲', '乙', '丙'], slots: 2 })
    const lot = h.state.lotteries.at(-1)!
    expect(redIssued(h.state)).toBe(0)
    h.ok({ type: 'LOTTERY_CANCEL', lotteryId: lot.lotteryId })
    expect(h.state.lotteries).toHaveLength(1)
    expect(h.state.lotteries[0].status).toBe('cancelled')
    h.ok({ type: 'MAKEUP_LOTTERY', labels: ['甲', '乙', '丙'], slots: 2 })
    const lot2 = h.state.lotteries.at(-1)!
    h.ok({ type: 'LOTTERY_CONFIRM', lotteryId: lot2.lotteryId })
    expect(redIssued(h.state)).toBe(2)
  })
})

describe('撤銷與更名', () => {
  it('撤銷需原因，恢復該關名額；更名不新增獎項', () => {
    const h = new Harness()
    h.roster('A', 'B')
    h.judge('zhuyin', 'M01', 'A', true)
    h.settle('zhuyin')
    h.confirm('zhuyin')
    const a = h.state.awards[0]
    expect(a.refType).toBe('contest')
    h.ok({ type: 'AWARD_RENAME', awardId: a.awardId, playerLabel: 'A2' })
    expect(h.state.awards).toHaveLength(1)
    expect(h.fail({ type: 'AWARD_REVOKE', awardId: a.awardId, reason: 'x' as never })).toBeTruthy()
    h.ok({ type: 'AWARD_REVOKE', awardId: a.awardId, reason: 'returned' })
    expect(redIssued(h.state)).toBe(0)
    expect(h.state.awards).toHaveLength(1)
    expect(bucketIssued(h.state, 'S05')).toBe(0)
  })
  it('已登記千元大獎的紅袋不可直接撤銷', () => {
    const h = new Harness()
    h.roster('A')
    h.judge('zhuyin', 'M01', 'A', true)
    h.settle('zhuyin')
    h.confirm('zhuyin')
    const a = h.state.awards[0]
    h.ok({ type: 'GRAND_CONFIRM', awardId: a.awardId, displayName: '' })
    expect(h.fail({ type: 'AWARD_REVOKE', awardId: a.awardId, reason: 'returned' })).toContain('千元')
  })
})

describe('綠袋', () => {
  it('S07 前不可登記；每座一份、每人一份、未出席需確認、上限 15', () => {
    const h = new Harness()
    expect(h.fail({ type: 'GREEN_CLAIM', seat: '01' })).toContain('揭曉前')
    h.goto('S07')
    h.ok({ type: 'GREEN_CLAIM', seat: '01', playerLabel: 'A' })
    expect(h.fail({ type: 'GREEN_CLAIM', seat: '01' })).toContain('已領取')
    expect(h.fail({ type: 'GREEN_CLAIM', seat: '02', playerLabel: 'a' })).toContain('每人一份')
    h.ok({ type: 'GREEN_ABSENT', seat: '03', absent: true })
    expect(h.fail({ type: 'GREEN_CLAIM', seat: '03' })).toContain('未出席')
    h.ok({ type: 'GREEN_CLAIM', seat: '03', useReserved: true })
    for (let i = 4; i <= 15; i++) h.ok({ type: 'GREEN_CLAIM', seat: String(i).padStart(2, '0') })
    h.ok({ type: 'GREEN_CLAIM', seat: '02' })
    expect(h.state.green.claims.filter((c) => c.status === 'claimed')).toHaveLength(15)
  })
})

describe('千元大獎', () => {
  it('必須從已發紅袋選擇；確認前不可播放慶祝；投影只在慶祝時看到金額與姓名', () => {
    const h = new Harness()
    h.roster('王小明')
    h.judge('zhuyin', 'M01', '王小明', true)
    h.settle('zhuyin')
    h.confirm('zhuyin')
    h.goto('S08')
    expect(h.fail({ type: 'GRAND_CELEBRATE' })).toContain('尚未確認')
    expect(h.fail({ type: 'GRAND_CONFIRM', awardId: 'nope', displayName: 'X' })).toBeTruthy()
    h.ok({ type: 'GRAND_CONFIRM', awardId: h.state.awards[0].awardId, displayName: '王小明' })
    expect(toPublic(h.state, EVENT_DATA).finale.grand).toBeNull()
    h.ok({ type: 'GRAND_CELEBRATE' })
    const g = toPublic(h.state, EVENT_DATA).finale.grand!
    expect(g.displayName).toBe('王小明')
    expect(g.amountTwd).toBe(1000)
    const replayBefore = h.state.awards.length
    h.ok({ type: 'GRAND_CELEBRATE' }) // 重播只改 playId
    expect(h.state.awards.length).toBe(replayBefore)
  })
})

describe('計時與緊急停止', () => {
  it('以時間戳計算：暫停/恢復不漂移；到 0 只停住', () => {
    const h = new Harness()
    h.ok({ type: 'TIMER_SET', durationMs: 20_000 })
    h.ok({ type: 'TIMER_START' })
    h.now += 7_000
    expect(timerRemaining(h.state.timer, h.now)).toBe(13_000)
    h.ok({ type: 'TIMER_PAUSE' })
    h.now += 60_000
    expect(timerRemaining(h.state.timer, h.now)).toBe(13_000)
    h.ok({ type: 'TIMER_RESUME' })
    h.now += 20_000
    expect(timerRemaining(h.state.timer, h.now)).toBe(0)
    expect(h.state.scene).toBe('S01')
    h.ok({ type: 'TIMER_EXTEND', ms: 10_000 })
    expect(timerRemaining(h.state.timer, h.now)).toBe(10_000)
  })
  it('緊急停止：暫停計時與開場、阻擋抽號；恢復後需個別繼續；已抽號與獎項保留', () => {
    const h = new Harness()
    h.goto('S04')
    h.draw()
    h.ok({ type: 'TIMER_SET', durationMs: 30_000 })
    h.ok({ type: 'TIMER_START' })
    h.ok({ type: 'EMERGENCY_STOP' })
    expect(h.state.timer.status).toBe('paused')
    expect(h.fail({ type: 'BINGO_DRAW' })).toContain('緊急停止')
    h.ok({ type: 'EMERGENCY_RESUME' })
    expect(h.state.timer.status).toBe('paused')
    expect(h.state.bingo.drawn).toHaveLength(1)
  })
  it('開場：播放→暫停→繼續→跳過→重播，切場不影響紀錄', () => {
    const h = new Harness()
    h.goto('S02')
    h.ok({ type: 'OPENING_PLAY' })
    h.now += 5_000
    h.ok({ type: 'OPENING_PAUSE' })
    expect(h.state.opening.offsetMs).toBe(5_000)
    h.ok({ type: 'OPENING_RESUME' })
    h.ok({ type: 'OPENING_SKIP' })
    expect(h.state.opening.status).toBe('finished')
    h.ok({ type: 'OPENING_REPLAY' })
    expect(h.state.opening.playId).toBe(2)
  })
})

describe('投影安全快照', () => {
  it('揭曉前不含答案與正解；不含備用題與未出題內容；S07 前不含座號；不含紅袋金額；只列得分者', () => {
    const h = new Harness()
    h.roster('甲', '乙')
    h.goto('S05')
    h.ok({ type: 'QA_SELECT', game: 'zhuyin', questionId: 'M01' })
    h.ok({ type: 'QA_SELECT', game: 'quiz', questionId: 'Q01' })
    let pub = toPublic(h.state, EVENT_DATA)
    const text = JSON.stringify(pub)
    expect(pub.qa.zhuyin!.answer).toBeUndefined()
    expect(text).not.toContain('"answer"')
    expect(text).not.toContain('"correctKey"')
    expect(text).not.toContain('小鬼當家')
    expect(pub.qa.quiz!.correctKey).toBeUndefined()
    expect(pub.qa.quiz!.explanation).toBeUndefined()
    expect(pub.qa.zhuyin!.hint).toBeUndefined()
    expect(text).not.toMatch(/procurement|composition|valueTwd|amountTwd|NT\$/)
    // 備用題與其他未出題目的內容不在公開快照
    for (const q of EVENT_DATA.bank.zhuyin.filter((x) => x.id !== 'M01')) expect(text).not.toContain(q.answer)
    for (const q of EVENT_DATA.bank.quiz.filter((x) => x.id !== 'Q01')) expect(text).not.toContain(q.prompt)
    expect(pub.mystery.claimedSeats).toBeNull()
    h.ok({ type: 'QA_JUDGE', game: 'zhuyin', correct: true, participantId: h.pid('甲') })
    h.ok({ type: 'BOARD_SHOW', game: 'zhuyin', visible: true })
    pub = toPublic(h.state, EVENT_DATA)
    expect(pub.board.zhuyin!.rows.map((r) => r.name)).toEqual(['甲'])
    expect(JSON.stringify(pub)).not.toContain('乙')
    expect(JSON.stringify(pub)).not.toContain(h.pid('甲'))
    h.ok({ type: 'QA_REVEAL', game: 'zhuyin' })
    pub = toPublic(h.state, EVENT_DATA)
    expect(pub.qa.zhuyin!.answer).toBe('小鬼當家')
    h.goto('S07')
    h.ok({ type: 'GREEN_CLAIM', seat: '05' })
    expect(toPublic(h.state, EVENT_DATA).mystery.claimedSeats).toBeNull()
    h.ok({ type: 'MYSTERY_PHASE', phase: 'reveal' })
    expect(toPublic(h.state, EVENT_DATA).mystery.claimedSeats).toEqual(['05'])
  })
})

describe('快照驗證與接管', () => {
  it('偵測不合法快照（重複抽號、超額、卡組不符）', () => {
    const h = new Harness()
    h.goto('S04')
    h.draw()
    expect(validateSnapshot(h.state, EVENT_DATA)).toEqual([])
    const bad = structuredClone(h.state)
    bad.bingo.drawn.push({ ...bad.bingo.drawn[0] })
    expect(validateSnapshot(bad, EVENT_DATA).join()).toContain('重複')
    const bad2 = structuredClone(h.state)
    bad2.cardSetId = 'other'
    expect(validateSnapshot(bad2, EVENT_DATA).join()).toContain('卡組')
  })
  it('接管 epoch 必須遞增', () => {
    const h = new Harness()
    h.ok({ type: 'TAKEOVER', writerEpoch: 2 })
    expect(h.fail({ type: 'TAKEOVER', writerEpoch: 2 })).toBeTruthy()
  })
  it('checksum 對內容敏感', () => {
    expect(checksum('a')).not.toBe(checksum('b'))
  })
  it('applyCommand 不修改輸入 state', () => {
    const h = new Harness()
    const before = JSON.stringify(h.state)
    applyCommand(h.state, { id: 'x', type: 'SCENE_GOTO', scene: 'S03' }, h.ctx())
    expect(JSON.stringify(h.state)).toBe(before)
  })
})
