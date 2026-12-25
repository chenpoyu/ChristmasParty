import { participantName, ranking } from './state'
import type { EventState, GameKey } from './types'

const GAME_LABEL: Record<GameKey, string> = { zhuyin: 'S05 注音積分戰', quiz: 'S06 知識搶答王' }
const t = (ms: number | null | undefined) => (ms ? new Date(ms).toLocaleString('zh-TW', { hour12: false }) : '')

/**
 * 活動紀錄 CSV（UTF-8 BOM、CRLF）。第一欄「類型」：
 * 紅袋、綠袋、千元大獎、參賽者、作答、名次、結算、決勝。
 * 作答紀錄含已更正（作廢）的資料與原因，不會靜默刪除歷史。
 */
export function buildCsv(s: EventState): string {
  const rows: (string | number)[][] = [['類型', '來源', '參照', '姓名', '狀態', '時間', '備註']]
  for (const a of s.awards)
    rows.push([
      '紅袋',
      a.bucket,
      a.refType === 'contest' ? `積分第${a.meta.rank}名（${a.meta.points} 分）${a.meta.viaTiebreak ? '經決勝' : ''}` : a.refId,
      a.playerLabel,
      a.status,
      t(a.createdAt),
      a.revokeReason ?? '',
    ])
  for (const g of s.green.claims) rows.push(['綠袋', '座位', g.seat, g.playerLabel, g.status, t(g.at), g.usedReserved ? '使用保留袋' : ''])
  if (s.grand.awardId) rows.push(['千元大獎', '', s.grand.awardId, s.grand.displayName ?? '', 'confirmed', t(s.grand.confirmedAt), ''])
  for (const p of s.roster ?? []) rows.push(['參賽者', '名冊', p.participantId, p.name, p.removed ? 'removed' : 'active', t(p.createdAt), ''])
  for (const a of s.attempts ?? [])
    rows.push([
      '作答',
      GAME_LABEL[a.game],
      a.questionId,
      participantName(s, a.participantId),
      a.voided ? 'voided' : a.result,
      t(a.at),
      `${a.kind === 'main' ? `主賽 ${a.points} 分` : a.kind === 'warmup' ? '暖身不計分' : a.kind === 'tiebreak' ? '同分決勝' : '加碼'}${a.voided ? `；更正：${a.voidReason}（${t(a.voidedAt)}）` : ''}`,
    ])
  for (const g of ['zhuyin', 'quiz'] as const) {
    if (!s.contest) break
    for (const r of ranking(s, g)) rows.push(['名次', GAME_LABEL[g], r.rank, r.name, `${r.points} 分`, '', `答對 ${r.correct} 題`])
    for (const st of s.contest[g].settlements) {
      rows.push(['結算', GAME_LABEL[g], st.settlementId, st.secured.map((p) => participantName(s, p)).join('、'), st.status, t(st.confirmedAt ?? st.at), `名額 ${st.quota}`])
      if (st.tiebreak)
        rows.push([
          '決勝',
          GAME_LABEL[g],
          st.tiebreak.tiebreakId,
          st.tiebreak.winners.map((p) => participantName(s, p)).join('、'),
          st.tiebreak.status,
          '',
          `同分 ${st.tiebreak.candidates.map((p) => participantName(s, p)).join('、')} 爭 ${st.tiebreak.slots} 名額；決勝題 ${st.tiebreak.questionIds.join('、') || '—'}${st.tiebreak.lotteryId ? '；公平抽籤' : ''}`,
        ])
    }
  }
  return '\ufeff' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n')
}
