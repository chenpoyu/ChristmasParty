import type { PublicState } from '@/core/publicView'

export type AudioStatus = 'running' | 'suspended' | 'muted' | 'unsupported' | 'preview'

export type SyncMsg =
  | { t: 'state'; hostId: string; pub: PublicState; force?: boolean }
  | { t: 'hb'; hostId: string; sessionId: string; rev: number; writer: boolean }
  | { t: 'hello'; clientId: string; role: 'presenter' | 'preview' | 'host' }
  | {
      t: 'status'
      clientId: string
      role: 'presenter' | 'preview'
      sessionId: string | null
      rev: number
      audio: AudioStatus
      visible: boolean
    }
  | { t: 'auth-changed'; hostId: string; rev: number }

export interface PresenterStatus {
  clientId: string
  role: 'presenter' | 'preview'
  sessionId: string | null
  rev: number
  audio: AudioStatus
  visible: boolean
  lastSeen: number
}
