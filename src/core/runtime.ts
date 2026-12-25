import eventConfig from '@config/event.config.json'
import cardSet from '@config/bingo-cards.json'
import bank from '@config/QUESTION-BANK.json'
import { validateData } from './data'
import { activeGreen, activeRoster, redIssued, bucketIssued, MAX_ROSTER } from './state'
import type { EventData, EventState } from './types'
import { SCENE_IDS } from './types'

export const EVENT_DATA: EventData = {
  config: eventConfig as unknown as EventData['config'],
  cardSet: cardSet as unknown as EventData['cardSet'],
  bank: bank as unknown as EventData['bank'],
}
export const DATA_ERRORS: string[] = validateData(EVENT_DATA)

/** crypto 安全、無偏差的 [0, n) 整數（拒絕取樣） */
export function secureRandomInt(n: number): number {
  if (!(Number.isInteger(n) && n > 0 && n <= 0x1_0000_0000)) throw new Error('randomInt 範圍錯誤')
  const limit = Math.floor(0x1_0000_0000 / n) * n
  const buf = new Uint32Array(1)
  for (;;) {
    crypto.getRandomValues(buf)
    if (buf[0] < limit) return buf[0] % n
  }
}

export function newId(prefix: string): string {
  const b = new Uint8Array(6)
  crypto.getRandomValues(b)
  return `${prefix}-${Date.now().toString(36)}-${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`
}

/** FNV-1a 32-bit，用於偵測快照毀損（非安全用途） */
export function checksum(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/** 匯入或還原快照前的完整性檢查；回傳錯誤清單 */
export function validateSnapshot(s: EventState, data: EventData): string[] {
  const errors: string[] = []
  if (!s || typeof s !== 'object') return ['不是有效的快照物件']
  if (s.schemaVersion !== 1 && s.schemaVersion !== 2) errors.push(`schemaVersion ${s.schemaVersion} 不支援`)
  if (s.cardSetId !== data.cardSet.cardSetId) errors.push(`卡組 ${s.cardSetId} 與目前卡組 ${data.cardSet.cardSetId} 不符`)
  if (!SCENE_IDS.includes(s.scene)) errors.push('場景不合法')
  if (s.mode !== 'live' && s.mode !== 'rehearsal') errors.push('mode 不合法')
  const nums = s.bingo?.drawn?.map((d) => d.number) ?? []
  if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > 50)) errors.push('抽號含不合法數字')
  if (new Set(nums).size !== nums.length) errors.push('抽號重複')
  if (s.bingo?.pending && nums.includes(s.bingo.pending.number)) errors.push('待揭曉號碼與已抽號碼重複')
  if (redIssued(s) > data.config.prizes.red.count) errors.push('紅袋超過全場上限')
  for (const b of ['S04', 'S05', 'S06'] as const)
    if (bucketIssued(s, b) > data.config.prizes.red.perSceneQuota[b]) errors.push(`${b} 紅袋超過配額`)
  const qIds = s.awards.filter((a) => a.status === 'issued' && a.refType === 'question').map((a) => a.refId)
  if (new Set(qIds).size !== qIds.length) errors.push('同一題發出超過一份')
  const cardIds = s.awards.filter((a) => a.status === 'issued' && a.refType === 'card').map((a) => a.refId)
  if (new Set(cardIds).size !== cardIds.length || cardIds.length > data.config.bingo.maxUniqueWinners)
    errors.push('Bingo 得主不合法')
  // Gate 2.1：積分獎每關每人最多一份、名冊上限、每題最多一位得分者
  for (const g of ['zhuyin', 'quiz'] as const) {
    const pids = (s.awards ?? []).filter((a) => a.status === 'issued' && a.refType === 'contest' && a.meta.game === g).map((a) => a.meta.participantId)
    if (new Set(pids).size !== pids.length) errors.push(`${g} 同一人重複取得積分紅袋`)
    const scored = (s.attempts ?? []).filter((a) => a.game === g && !a.voided && a.result === 'correct').map((a) => a.questionId)
    if (new Set(scored).size !== scored.length) errors.push(`${g} 同一題有多位得分者`)
  }
  if (s.roster && activeRoster(s).length > MAX_ROSTER) errors.push('名冊超過上限')
  const seats = activeGreen(s).map((c) => c.seat)
  if (new Set(seats).size !== seats.length || seats.length > data.config.prizes.green.count) errors.push('綠袋紀錄不合法')
  return errors
}
