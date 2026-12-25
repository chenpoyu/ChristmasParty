import type { BingoCardSet, EventConfig, EventData, QuestionBank } from './types'
import { SCENE_IDS } from './types'

/** 驗證 Bingo 卡組：15 張、5×5、每張 25 個不重複、範圍內、卡號唯一。回傳錯誤清單。 */
export function validateCardSet(set: BingoCardSet, expectedCount = 15): string[] {
  const errors: string[] = []
  if (set.freeCenter) errors.push('卡組不可有免費格')
  if (!Array.isArray(set.cards)) return ['cards 不是陣列']
  if (set.cards.length !== expectedCount) errors.push(`卡片數量 ${set.cards.length}，預期 ${expectedCount}`)
  const ids = new Set<string>()
  for (const card of set.cards) {
    if (ids.has(card.cardId)) errors.push(`卡號重複 ${card.cardId}`)
    ids.add(card.cardId)
    if (card.grid.length !== set.size || card.grid.some((r) => r.length !== set.size)) {
      errors.push(`卡 ${card.cardId} 不是 ${set.size}×${set.size}`)
      continue
    }
    const flat = card.grid.flat()
    if (new Set(flat).size !== flat.length) errors.push(`卡 ${card.cardId} 有重複數字`)
    if (flat.some((n) => !Number.isInteger(n) || n < set.range.min || n > set.range.max))
      errors.push(`卡 ${card.cardId} 有超出範圍的數字`)
  }
  return errors
}

export function validateConfig(cfg: EventConfig): string[] {
  const errors: string[] = []
  const ids = cfg.scenes.map((s) => s.id)
  if (ids.join() !== SCENE_IDS.join()) errors.push('scenes 必須依序為 S01–S09')
  const q = cfg.prizes.red.perSceneQuota
  const sum = q.S04 + q.S05 + q.S06
  if (sum > cfg.prizes.red.count) errors.push(`各關配額總和 ${sum} 超過紅袋 ${cfg.prizes.red.count}`)
  if (cfg.prizes.green.seatLabels.length !== cfg.prizes.green.count) errors.push('綠袋座號數量與 count 不符')
  if (cfg.bingo.drawMin !== 1 || cfg.bingo.drawMax !== 50) errors.push('Bingo 號碼範圍必須為 1–50')
  if (cfg.prizes.grandPrize.extraDraw) errors.push('千元大獎不得另外抽獎（extraDraw 必須為 false）')
  const comp = cfg.prizes.red.composition ?? []
  const compCount = comp.reduce((n, c) => n + c.count, 0)
  if (comp.length && compCount !== cfg.prizes.red.count) errors.push(`紅袋組成 ${compCount} 份與 count ${cfg.prizes.red.count} 不符`)
  if (comp.some((c) => c.valueTwd % 100 !== 0)) errors.push('紅袋金額必須為百元整數倍')
  if (comp.length && !comp.some((c) => c.valueTwd === cfg.prizes.grandPrize.celebrationAmountTwd))
    errors.push('紅袋組成必須包含千元大獎')
  const budget = (cfg.prizes as { budgetTwd?: { total: number } }).budgetTwd
  if (budget && comp.length) {
    const total = comp.reduce((n, c) => n + c.valueTwd * c.count, 0) + cfg.prizes.green.count * cfg.prizes.green.unitValueTwd
    if (total !== budget.total) errors.push(`獎品總額 ${total} 與預算 ${budget.total} 不符`)
  }
  return errors
}

export function validateBank(bank: QuestionBank): string[] {
  const errors: string[] = []
  const ids = new Set<string>()
  const r = bank.rules
  const warm = bank.zhuyin.filter((z) => z.role === 'warmup')
  const formalAnswers = new Set(bank.zhuyin.filter((z) => z.role !== 'warmup').map((z) => z.answer))
  for (const w of warm) if (formalAnswers.has(w.answer)) errors.push(`暖身題 ${w.id} 答案與正式／備用題重複`)
  for (const z of bank.zhuyin) {
    if (ids.has(z.id)) errors.push(`題號重複 ${z.id}`)
    ids.add(z.id)
    const chars = [...z.answer].filter((ch) => /\p{Script=Han}/u.test(ch))
    if (chars.length !== z.code.length) errors.push(`${z.id} 注音數 ${z.code.length} 與答案字數 ${chars.length} 不符`)
    if (z.code.some((c) => !/^[\u3105-\u3129]$/.test(c))) errors.push(`${z.id} 含非注音符號`)
    if (z.role === 'warmup') {
      if (z.points !== 0) errors.push(`暖身題 ${z.id} 不可計分`)
      continue
    }
    if (z.points !== r.points[z.difficulty]) errors.push(`${z.id} 分數 ${z.points} 與難度 ${z.difficulty} 不符`)
    if (z.durationSeconds !== r.durationSeconds[z.difficulty]) errors.push(`${z.id} 倒數與難度不符`)
    const [lo, hi] = r.zhuyinLength[z.difficulty]
    if (chars.length < lo || chars.length > hi) errors.push(`${z.id} 答案 ${chars.length} 字不符合${z.difficulty}難度（${lo}–${hi} 字）`)
  }
  for (const q of bank.quiz) {
    if (ids.has(q.id)) errors.push(`題號重複 ${q.id}`)
    ids.add(q.id)
    if (q.role !== 'warmup' && q.points !== r.points[q.difficulty]) errors.push(`${q.id} 分數 ${q.points} 與難度 ${q.difficulty} 不符`)
    if (q.role !== 'warmup' && q.durationSeconds !== r.durationSeconds[q.difficulty]) errors.push(`${q.id} 倒數與難度不符`)
    if (q.type === 'choice') {
      if (!q.options?.length || !q.options.some((o) => o.key === q.correctKey)) errors.push(`${q.id} 選擇題正解不在選項中`)
    } else if (q.type === 'boolean') {
      if (typeof q.correct !== 'boolean') errors.push(`${q.id} 是非題缺 correct`)
    } else if (q.type === 'open') {
      if (!q.needsReview && !q.acceptedAnswers?.length) errors.push(`${q.id} 開放題缺可接受答案`)
    }
  }
  for (const g of ['zhuyin', 'quiz'] as const) {
    const list: { id: string; role: string }[] = bank[g]
    const order = r.defaultOrder[g]
    const backups = r.backups[g]
    if (new Set(order).size !== order.length) errors.push(`${g} 預設出題順序有重複`)
    if (order.some((id) => backups.includes(id))) errors.push(`${g} 正式題與備用題重複`)
    for (const id of [...order, ...backups]) {
      const q = list.find((x) => x.id === id)
      if (!q) errors.push(`${g} 出題設定引用不存在的題目 ${id}`)
      else if (q.role === 'warmup') errors.push(`${g} 暖身題不可列入正式或備用題`)
    }
  }
  return errors
}

export function validateData(data: EventData): string[] {
  return [
    ...validateConfig(data.config),
    ...validateCardSet(data.cardSet, data.config.maxParticipants),
    ...validateBank(data.bank),
  ]
}

/** 題目可否用於正式場：needsReview 或 review 角色一律不可選 */
export function isSelectable(q: { role: string; needsReview: boolean }): boolean {
  return !q.needsReview && q.role !== 'review'
}
