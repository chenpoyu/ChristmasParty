import { useHost } from './store'
import { ask } from './dialog'
import type { Award } from '@/core/types'

/** 撤銷紅袋：必須選擇實物狀態並勾選確認 */
export async function revokeAward(a: Award) {
  const host = useHost()
  const r = await ask({
    title: `撤銷紅袋：${a.playerLabel}`,
    message: `來源 ${a.bucket}／${a.refId}。撤銷後該關配額會恢復，紀錄保留在 ledger。`,
    danger: true,
    choices: [
      { value: 'notDelivered', label: '實體紅袋尚未交付' },
      { value: 'returned', label: '實體紅袋已取回' },
    ],
    checks: ['我已確認實物狀態與上方選擇一致'],
    confirmText: '撤銷',
  })
  if (r.ok) host.run({ type: 'AWARD_REVOKE', awardId: a.awardId, reason: r.choice as 'notDelivered' | 'returned' }, '已撤銷')
}

export async function renameAward(a: Award) {
  const host = useHost()
  const r = await ask({ title: '修改顯示名稱', input: { label: '顯示名稱', value: a.playerLabel } })
  if (r.ok && r.value.trim()) host.run({ type: 'AWARD_RENAME', awardId: a.awardId, playerLabel: r.value }, '已更名')
}

export async function askName(title: string, message?: string): Promise<string | null> {
  const r = await ask({ title, message, input: { label: '得主顯示名稱（可用簡稱或代號）', placeholder: '例如：小明、財務部 Amy' } })
  return r.ok && r.value.trim() ? r.value.trim() : null
}
