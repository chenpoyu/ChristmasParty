import { toPublic } from '@/core/publicView'
import { applyCommand } from '@/core/reducer'
import { EVENT_DATA, newId, secureRandomInt, validateSnapshot } from '@/core/runtime'
import { createInitialState, migrateState } from '@/core/state'
import type { CommandInput, EventState, Mode } from '@/core/types'
import type { PresenterStatus, SyncMsg } from './protocol'
import { KEYS, clearMode, loadAuth, persist, readAuthMeta, writePub } from './storage'

export type HostRole = 'starting' | 'writer' | 'readonly'
export interface DispatchResult {
  ok: boolean
  error?: string
}

/**
 * Host 權威寫入端。
 * - 單一寫入者：Web Locks（ifAvailable / steal）＋ 快照中的 writerEpoch 作為 fencing token。
 * - 寫入順序：validate（reducer）→ persist（失敗即回滾）→ broadcast。
 */
export class HostEngine {
  readonly hostId = newId('host')
  readonly data = EVENT_DATA
  state!: EventState
  role: HostRole = 'starting'
  lockSupported = typeof navigator !== 'undefined' && !!navigator.locks
  notice: string | null = null
  presenters = new Map<string, PresenterStatus>()
  private channel: BroadcastChannel
  private releaseLock: (() => void) | null = null
  private listeners = new Set<() => void>()
  private hbTimer: number | undefined
  private revealTimer: number | undefined

  constructor(readonly mode: Mode) {
    this.channel = new BroadcastChannel(KEYS.channel(mode))
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  private emit() {
    this.listeners.forEach((fn) => fn())
  }

  async start(): Promise<void> {
    this.reloadFromStorage(true)
    this.channel.onmessage = (e: MessageEvent<SyncMsg>) => this.onMessage(e.data)
    window.addEventListener('storage', this.onStorage)
    await this.acquireLock(false)
    this.hbTimer = window.setInterval(() => this.heartbeat(), 1000)
    this.heartbeat()
  }

  stop() {
    window.clearInterval(this.hbTimer)
    window.clearTimeout(this.revealTimer)
    window.removeEventListener('storage', this.onStorage)
    this.releaseLock?.()
    this.channel.close()
  }

  /** 從 storage 載入；不存在時（且允許）初始化新場次 */
  private reloadFromStorage(allowInit: boolean) {
    const r = loadAuth(this.mode)
    if (r.kind === 'ok' || r.kind === 'recovered') {
      // 舊版快照（Gate 1/2）只補欄位、不刪除任何紀錄
      const migrated = migrateState(r.state, this.data)
      const errs = validateSnapshot(migrated, this.data)
      if (errs.length) this.notice = `快照檢查警告：${errs.join('；')}`
      this.state = migrated
      if (r.kind === 'recovered') this.notice = r.reason
    } else if (r.kind === 'corrupt') {
      this.notice = `${r.reason}。請由「維護」匯入最近的匯出檔，或在確認後重設。`
      this.state ??= createInitialState(this.mode, newId('S'), Date.now(), this.data)
    } else if (allowInit || !this.state) {
      this.state = createInitialState(this.mode, newId('S'), Date.now(), this.data)
    }
  }

  private async acquireLock(steal: boolean): Promise<boolean> {
    if (!this.lockSupported) {
      this.notice = '此瀏覽器不支援 Web Locks：僅以 writerEpoch 防止雙 Host 寫入，請勿開啟兩個 Host。'
      this.becomeWriter()
      return true
    }
    return new Promise<boolean>((resolveAcquire) => {
      const opts: LockOptions = steal ? { steal: true } : { ifAvailable: true }
      navigator.locks
        .request(KEYS.lock(this.mode), opts, (lock) => {
          if (!lock) {
            this.role = 'readonly'
            this.emit()
            resolveAcquire(false)
            return undefined
          }
          return new Promise<void>((release) => {
            this.releaseLock = release
            resolveAcquire(true)
            this.becomeWriter()
          })
        })
        .catch(() => {
          // 鎖被其他 Host 以 steal 接管
          this.demote('控制權已被另一個 Host 視窗接管；此視窗改為唯讀。')
          resolveAcquire(false)
        })
    })
  }

  private becomeWriter() {
    this.reloadFromStorage(false)
    this.role = 'writer'
    if (!readAuthMeta(this.mode)) {
      // 新場次：立刻寫入初始快照
      try {
        persist(this.state, toPublic(this.state, this.data))
      } catch (e) {
        this.notice = `初始快照寫入失敗：${(e as Error).message}`
      }
    }
    this.broadcastState(true)
    this.scheduleReveal()
    this.emit()
  }

  private demote(reason: string) {
    this.role = 'readonly'
    this.releaseLock = null
    this.notice = reason
    window.clearTimeout(this.revealTimer)
    this.reloadFromStorage(false)
    this.emit()
  }

  /** 明確接管：取得鎖、從 storage 重新載入、遞增 writerEpoch */
  async takeover(): Promise<DispatchResult> {
    const ok = await this.acquireLock(true)
    if (!ok) return { ok: false, error: '接管失敗' }
    const meta = readAuthMeta(this.mode)
    const epoch = Math.max(meta?.writerEpoch ?? 0, this.state.writerEpoch) + 1
    this.notice = null
    return this.dispatch({ type: 'TAKEOVER', writerEpoch: epoch })
  }

  dispatch(input: CommandInput): DispatchResult {
    if (this.role !== 'writer') return { ok: false, error: '此 Host 為唯讀，請先「接管控制」' }
    // fencing：若 storage 中已有更新的寫入者或更新的版本，立即降為唯讀
    const meta = readAuthMeta(this.mode)
    if (meta && (meta.writerEpoch > this.state.writerEpoch || meta.revision > this.state.revision)) {
      this.demote('偵測到其他 Host 已寫入新狀態；此視窗改為唯讀。')
      return { ok: false, error: '另一個 Host 已接管，操作未執行' }
    }
    const cmd = { ...input, id: newId('cmd') } as Parameters<typeof applyCommand>[1]
    const r = applyCommand(this.state, cmd, {
      now: Date.now(),
      randomInt: secureRandomInt,
      newId,
      data: this.data,
    })
    if (!r.ok) return { ok: false, error: r.error }
    if (r.duplicate) return { ok: true }
    const pub = toPublic(r.state, this.data)
    try {
      persist(r.state, pub)
    } catch (e) {
      return { ok: false, error: `儲存失敗，操作已阻止（${(e as Error).message}）。請立即匯出紀錄。` }
    }
    this.state = r.state
    this.broadcastState(false)
    this.channel.postMessage({ t: 'auth-changed', hostId: this.hostId, rev: this.state.revision } satisfies SyncMsg)
    this.scheduleReveal()
    this.emit()
    return { ok: true }
  }

  /** 抽號動畫結束後自動揭曉（只有寫入者執行；重開 Host 時逾時的 pending 會立即揭曉） */
  private scheduleReveal() {
    window.clearTimeout(this.revealTimer)
    const p = this.state.bingo.pending
    if (!p || this.role !== 'writer' || this.state.emergency.stopped) return
    const due = p.createdAt + p.rollMs + p.revealMs - Date.now()
    this.revealTimer = window.setTimeout(() => {
      const cur = this.state.bingo.pending
      if (cur && cur.drawId === p.drawId) this.dispatch({ type: 'BINGO_REVEAL', drawId: p.drawId })
    }, Math.max(0, due))
  }

  /** 以權威狀態完整重建公開快照並強制推送（處理公開快照與權威快照不一致） */
  resync(): DispatchResult {
    if (this.role !== 'writer') return { ok: false, error: '唯讀 Host 不可重送' }
    try {
      writePub(this.mode, toPublic(this.state, this.data))
    } catch (e) {
      return { ok: false, error: (e as Error).message }
    }
    this.broadcastState(true)
    return { ok: true }
  }

  /** 重設場次（呼叫端負責二次確認與先匯出） */
  reset(): DispatchResult {
    if (this.role !== 'writer') return { ok: false, error: '唯讀 Host 不可重設' }
    const epoch = this.state.writerEpoch + 1
    clearMode(this.mode)
    this.state = createInitialState(this.mode, newId('S'), Date.now(), this.data)
    this.state.writerEpoch = epoch
    try {
      persist(this.state, toPublic(this.state, this.data))
    } catch (e) {
      return { ok: false, error: (e as Error).message }
    }
    this.broadcastState(true)
    this.emit()
    return { ok: true }
  }

  /** 匯入快照：驗證後以新 revision 寫入（保留原 sessionId，提高 revision 讓投影接受） */
  importSnapshot(snapshot: EventState): DispatchResult {
    if (this.role !== 'writer') return { ok: false, error: '唯讀 Host 不可匯入' }
    if (!snapshot || typeof snapshot !== 'object') return { ok: false, error: '匯入被拒：不是有效的快照物件' }
    if (snapshot.schemaVersion !== 1 && snapshot.schemaVersion !== 2) return { ok: false, error: `匯入被拒：schemaVersion ${snapshot.schemaVersion} 不支援` }
    snapshot = migrateState(snapshot, this.data)
    const errs = validateSnapshot(snapshot, this.data)
    if (errs.length) return { ok: false, error: `匯入被拒：${errs.join('；')}` }
    if (snapshot.mode !== this.mode) return { ok: false, error: `快照模式為 ${snapshot.mode}，目前為 ${this.mode}` }
    const next: EventState = {
      ...structuredClone(snapshot),
      revision: Math.max(snapshot.revision, this.state.revision) + 1,
      writerEpoch: this.state.writerEpoch,
      updatedAt: Date.now(),
    }
    try {
      persist(next, toPublic(next, this.data))
    } catch (e) {
      return { ok: false, error: (e as Error).message }
    }
    this.state = next
    this.broadcastState(true)
    this.scheduleReveal()
    this.emit()
    return { ok: true }
  }

  private broadcastState(force: boolean) {
    this.channel.postMessage({ t: 'state', hostId: this.hostId, pub: toPublic(this.state, this.data), force } satisfies SyncMsg)
  }

  private heartbeat() {
    this.channel.postMessage({
      t: 'hb',
      hostId: this.hostId,
      sessionId: this.state.sessionId,
      rev: this.state.revision,
      writer: this.role === 'writer',
    } satisfies SyncMsg)
    // 清掉 8 秒沒回報的投影端
    const now = Date.now()
    let changed = false
    for (const [id, p] of this.presenters) {
      if (now - p.lastSeen > 8000) {
        this.presenters.delete(id)
        changed = true
      }
    }
    if (changed) this.emit()
  }

  private onMessage(msg: SyncMsg) {
    if (msg.t === 'hello' && this.role === 'writer') this.broadcastState(true)
    if (msg.t === 'status') {
      this.presenters.set(msg.clientId, { ...msg, lastSeen: Date.now() })
      this.emit()
    }
    if (msg.t === 'auth-changed' && this.role === 'readonly') {
      this.reloadFromStorage(false)
      this.emit()
    }
  }

  private onStorage = (e: StorageEvent) => {
    if (e.key !== KEYS.auth(this.mode)) return
    if (this.role === 'readonly') {
      this.reloadFromStorage(false)
      this.emit()
    } else if (this.role === 'writer') {
      const meta = readAuthMeta(this.mode)
      if (meta && meta.writerEpoch > this.state.writerEpoch) this.demote('偵測到其他 Host 接管；此視窗改為唯讀。')
    }
  }
}
