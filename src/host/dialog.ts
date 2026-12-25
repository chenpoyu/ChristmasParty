import { reactive } from 'vue'

export interface DialogOptions {
  title: string
  message?: string
  danger?: boolean
  confirmText?: string
  /** 必須勾選的確認項 */
  checks?: string[]
  /** 單選（例如撤銷原因） */
  choices?: { value: string; label: string }[]
  /** 文字輸入 */
  input?: { label: string; value?: string; placeholder?: string; multiline?: boolean }
  /** 必須逐字輸入的確認文字 */
  requireText?: string
}
export interface DialogResult {
  ok: boolean
  value: string
  choice: string
}

export const dialogState = reactive({
  open: false,
  opts: null as DialogOptions | null,
  resolve: null as ((r: DialogResult) => void) | null,
})

export function ask(opts: DialogOptions): Promise<DialogResult> {
  return new Promise((resolve) => {
    dialogState.opts = opts
    dialogState.resolve = resolve
    dialogState.open = true
  })
}

export function closeDialog(r: DialogResult) {
  dialogState.open = false
  dialogState.resolve?.(r)
  dialogState.resolve = null
}

export const toasts = reactive<{ id: number; text: string; kind: 'error' | 'ok' | 'info' }[]>([])
let tid = 0
export function toast(text: string, kind: 'error' | 'ok' | 'info' = 'info') {
  const id = ++tid
  toasts.push({ id, text, kind })
  // 最多同時顯示 3 則，避免連續操作時蓋住操作區（錯誤訊息優先保留）
  while (toasts.length > 3) {
    const i = toasts.findIndex((t) => t.kind !== 'error')
    toasts.splice(i >= 0 ? i : 0, 1)
  }
  setTimeout(() => {
    const i = toasts.findIndex((t) => t.id === id)
    if (i >= 0) toasts.splice(i, 1)
  }, kind === 'error' ? 6000 : 2600)
}
