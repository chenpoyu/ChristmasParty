import { newId } from '@/core/runtime'
import type { PublicState } from '@/core/publicView'
import type { Mode } from '@/core/types'
import type { AudioStatus, SyncMsg } from './protocol'
import { KEYS, loadPub } from './storage'

/**
 * 投影端：只讀。來源有三：啟動時讀 localStorage 公開快照、BroadcastChannel、storage 事件（備援）。
 * 舊或重複 revision 一律忽略；sessionId 不同（重設或匯入）或 Host 強制重送時全量取代。
 */
export class PresenterClient {
  readonly clientId = newId('pres')
  pub: PublicState | null = null
  lastHostSeen = 0
  audioStatus: () => AudioStatus = () => 'unsupported'
  private channel: BroadcastChannel
  private listeners = new Set<() => void>()
  private timer: number | undefined

  constructor(
    readonly mode: Mode,
    readonly role: 'presenter' | 'preview',
  ) {
    this.channel = new BroadcastChannel(KEYS.channel(mode))
  }

  onChange(fn: () => void) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  start() {
    this.accept(loadPub(this.mode), true)
    this.channel.onmessage = (e: MessageEvent<SyncMsg>) => {
      const m = e.data
      if (m.t === 'state') {
        this.lastHostSeen = Date.now()
        this.accept(m.pub, !!m.force)
      } else if (m.t === 'hb') {
        this.lastHostSeen = Date.now()
        if (m.writer && (!this.pub || m.sessionId !== this.pub.sessionId || m.rev > this.pub.revision)) {
          // 心跳顯示 Host 有更新版本：從 storage 補讀
          this.accept(loadPub(this.mode), false)
        }
      }
    }
    window.addEventListener('storage', this.onStorage)
    this.channel.postMessage({ t: 'hello', clientId: this.clientId, role: this.role } satisfies SyncMsg)
    this.timer = window.setInterval(() => this.sendStatus(), 2000)
    this.sendStatus()
  }

  stop() {
    window.clearInterval(this.timer)
    window.removeEventListener('storage', this.onStorage)
    this.channel.close()
  }

  get hostAlive() {
    return Date.now() - this.lastHostSeen < 6000
  }

  sendStatus() {
    this.channel.postMessage({
      t: 'status',
      clientId: this.clientId,
      role: this.role,
      sessionId: this.pub?.sessionId ?? null,
      rev: this.pub?.revision ?? -1,
      audio: this.audioStatus(),
      visible: document.visibilityState === 'visible',
    } satisfies SyncMsg)
  }

  private accept(p: PublicState | null, force: boolean) {
    if (!p) return
    const cur = this.pub
    if (cur && p.mode !== cur.mode) return
    if (!cur || force || p.sessionId !== cur.sessionId || p.revision > cur.revision) {
      this.pub = p
      this.listeners.forEach((fn) => fn())
      this.sendStatus()
    }
  }

  private onStorage = (e: StorageEvent) => {
    if (e.key === KEYS.pub(this.mode)) this.accept(loadPub(this.mode), false)
  }
}
