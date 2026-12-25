import { describe, expect, it } from 'vitest'
import { toPublic } from '@/core/publicView'
import { EVENT_DATA } from '@/core/runtime'
import { Harness } from './helpers'

/** Gate 3：決勝顯示與結算狀態切換（只改顯示與必要狀態，不改規則） */
function tied() {
  const h = new Harness()
  h.roster('甲', '乙', '丙', '丁')
  h.goto('S06')
  h.judge('quiz', 'Q05', '甲', true) // 3
  h.judge('quiz', 'Q03', '乙', true) // 2
  h.judge('quiz', 'Q09', '丙', true) // 2
  h.judge('quiz', 'Q16', '丁', true) // 2
  h.settle('quiz')
  return h
}
const pub = (h: Harness) => toPublic(h.state, EVENT_DATA)

describe('Gate 3 決勝顯示', () => {
  it('結算待確認：排行榜為 pending，不顯示「得獎」', () => {
    const h = tied()
    const b = pub(h).board.quiz!
    expect(b.settled).toBe(false)
    expect(b.rows.filter((r) => r.winner)).toHaveLength(0)
    expect(b.rows.filter((r) => r.pending).map((r) => r.name)).toEqual(['甲'])
  })
  it('開始決勝出題時收起排行榜；決勝題標示為 tiebreak；答對不加主賽積分', () => {
    const h = tied()
    h.ok({ type: 'TIEBREAK_QUESTION', game: 'quiz', questionId: 'Q02' })
    expect(pub(h).board.quiz).toBeNull()
    expect(pub(h).qa.quiz!.kind).toBe('tiebreak')
    h.ok({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('乙') })
    const q = pub(h).qa.quiz!
    expect(q.scorer).toEqual(expect.objectContaining({ name: '乙', points: 0 }))
    // 主持人可再開啟排行榜
    h.ok({ type: 'BOARD_SHOW', game: 'quiz', visible: true, final: true })
    expect(pub(h).board.quiz!.rows.find((r) => r.name === '乙')!.points).toBe(2)
  })
  it('確認發獎後自動顯示最終排行榜（得獎）；決勝題仍標示為 tiebreak', () => {
    const h = tied()
    h.ok({ type: 'TIEBREAK_QUESTION', game: 'quiz', questionId: 'Q02' })
    h.ok({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('乙') })
    h.ok({ type: 'TIEBREAK_QUESTION', game: 'quiz', questionId: 'Q06' })
    h.ok({ type: 'QA_JUDGE', game: 'quiz', correct: true, participantId: h.pid('丁') })
    h.confirm('quiz')
    const p = pub(h)
    expect(p.board.quiz!.settled).toBe(true)
    expect(p.board.quiz!.rows.filter((r) => r.winner).map((r) => r.name).sort()).toEqual(['丁', '乙', '甲'].sort())
    expect(p.board.quiz!.rows.filter((r) => r.pending)).toHaveLength(0)
    expect(p.qa.quiz!.kind).toBe('tiebreak')
  })
})
