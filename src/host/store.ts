import { defineStore } from 'pinia'
import { computed, shallowRef, triggerRef } from 'vue'
import { HostEngine } from '@/sync/hostEngine'
import type { CommandInput, Mode } from '@/core/types'
import { toast } from './dialog'

export const useHost = defineStore('host', () => {
  const engine = shallowRef<HostEngine | null>(null)
  const state = computed(() => engine.value!.state)
  const role = computed(() => engine.value?.role ?? 'starting')

  async function start(mode: Mode) {
    const e = new HostEngine(mode)
    engine.value = e
    e.onChange(() => triggerRef(engine))
    await e.start()
    triggerRef(engine)
  }

  /** 送出指令；失敗時顯示錯誤並回傳 false */
  function run(cmd: CommandInput, okText?: string): boolean {
    const r = engine.value!.dispatch(cmd)
    if (!r.ok) toast(r.error ?? '操作失敗', 'error')
    else if (okText) toast(okText, 'ok')
    return r.ok
  }

  return { engine, state, role, start, run }
})
