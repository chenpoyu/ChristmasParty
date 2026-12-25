import { inject, type InjectionKey, type Ref, type ShallowRef } from 'vue'
import type { FxEngine } from '@/fx/FxEngine'
import type { AudioEngine } from '@/audio/AudioEngine'

export interface PresenterCtx {
  fx: ShallowRef<FxEngine | null>
  audio: AudioEngine | null
  now: Ref<number>
  /** 首次載入（重新整理）時為 true：場景據此直接呈現最終狀態、不播放一次性特效 */
  booting: Ref<boolean>
  frozen: Ref<boolean>
}
export const CTX: InjectionKey<PresenterCtx> = Symbol('presenter-ctx')
export function usePresenter(): PresenterCtx {
  const c = inject(CTX)
  if (!c) throw new Error('presenter ctx missing')
  return c
}
