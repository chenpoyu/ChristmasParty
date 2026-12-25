import { checksum } from '@/core/runtime'
import type { PublicState } from '@/core/publicView'
import type { EventState, Mode } from '@/core/types'

export const ns = (mode: Mode) => `xmas26:${mode}`
export const KEYS = {
  auth: (m: Mode) => `${ns(m)}:auth`,
  pub: (m: Mode) => `${ns(m)}:pub`,
  backup: (m: Mode, slot: number) => `${ns(m)}:bak:${slot}`,
  channel: (m: Mode) => `${ns(m)}:channel`,
  lock: (m: Mode) => `${ns(m)}:host-writer`,
}
export const BACKUP_SLOTS = 30

interface Envelope<T> {
  v: 1
  sum: string
  savedAt: number
  data: T
}

function wrap<T>(data: T): string {
  const body = JSON.stringify(data)
  return JSON.stringify({ v: 1, sum: checksum(body), savedAt: Date.now(), data } satisfies Envelope<T>)
}

function unwrap<T>(raw: string | null): { data: T; savedAt: number } | null {
  if (!raw) return null
  try {
    const env = JSON.parse(raw) as Envelope<T>
    if (env.v !== 1 || checksum(JSON.stringify(env.data)) !== env.sum) return null
    return { data: env.data, savedAt: env.savedAt }
  } catch {
    return null
  }
}

/** 寫入權威快照 + 公開快照 + 環狀備份。任何一步失敗都丟出例外，由呼叫端回滾。 */
export function persist(state: EventState, pub: PublicState): void {
  const m = state.mode
  localStorage.setItem(KEYS.auth(m), wrap(state))
  localStorage.setItem(KEYS.pub(m), wrap(pub))
  try {
    localStorage.setItem(KEYS.backup(m, state.revision % BACKUP_SLOTS), wrap(state))
  } catch {
    // 備份寫入失敗不阻斷（主快照已成功），但清掉最舊備份以騰出空間
    localStorage.removeItem(KEYS.backup(m, (state.revision + 1) % BACKUP_SLOTS))
  }
}

export function writePub(mode: Mode, pub: PublicState): void {
  localStorage.setItem(KEYS.pub(mode), wrap(pub))
}

export type AuthLoad =
  | { kind: 'ok'; state: EventState }
  | { kind: 'empty' }
  | { kind: 'recovered'; state: EventState; reason: string }
  | { kind: 'corrupt'; reason: string }

/** 讀取權威快照；主快照毀損時改用最新的有效備份 */
export function loadAuth(mode: Mode): AuthLoad {
  const raw = localStorage.getItem(KEYS.auth(mode))
  const main = unwrap<EventState>(raw)
  if (main) return { kind: 'ok', state: main.data }
  const backups = listBackups(mode)
  if (!raw) return backups.length ? { kind: 'recovered', state: backups[0].state, reason: '主快照不存在，已載入最新備份' } : { kind: 'empty' }
  if (backups.length) return { kind: 'recovered', state: backups[0].state, reason: '主快照校驗失敗，已載入最新備份' }
  return { kind: 'corrupt', reason: '主快照校驗失敗且沒有可用備份' }
}

export function readAuthMeta(mode: Mode): { writerEpoch: number; revision: number; sessionId: string } | null {
  const main = unwrap<EventState>(localStorage.getItem(KEYS.auth(mode)))
  return main ? { writerEpoch: main.data.writerEpoch, revision: main.data.revision, sessionId: main.data.sessionId } : null
}

export function loadPub(mode: Mode): PublicState | null {
  return unwrap<PublicState>(localStorage.getItem(KEYS.pub(mode)))?.data ?? null
}

export function listBackups(mode: Mode): { state: EventState; savedAt: number }[] {
  const out: { state: EventState; savedAt: number }[] = []
  for (let i = 0; i < BACKUP_SLOTS; i++) {
    const b = unwrap<EventState>(localStorage.getItem(KEYS.backup(mode, i)))
    if (b) out.push({ state: b.data, savedAt: b.savedAt })
  }
  return out.sort((a, b) => b.state.revision - a.state.revision || b.savedAt - a.savedAt)
}

/** 清除某模式的全部資料（重設用） */
export function clearMode(mode: Mode): void {
  const prefix = `${ns(mode)}:`
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k?.startsWith(prefix)) keys.push(k)
  }
  keys.forEach((k) => localStorage.removeItem(k))
}
