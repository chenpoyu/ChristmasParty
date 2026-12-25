import { onBeforeUnmount, ref, watch } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import type { PublicQuestion } from '@/core/publicView'

export const JUDGE_FLASH_MS = 1600

/**
 * 正誤回饋（答對了／答錯換人搶）的生命週期（Gate 2.1 修正 S06 殘留）。
 * - 只在「同一題的判定序號增加」且判定發生在 1.6 秒內時顯示；重新整理、晚開投影不重播。
 * - 新的鎖定、揭曉、換題、重新出題、清除題目、切場（元件卸載）都會立即取消前一次回饋。
 * - 以自有計時器移除元素，不依賴 CSS animation 結束（背景分頁節流時也不會殘留）。
 */
export function useJudgeFlash(q: ComputedRef<PublicQuestion | null>, booting: Ref<boolean>) {
  const flash = ref<{ key: string; kind: 'correct' | 'wrong'; name: string | null } | null>(null)
  let timer: number | undefined
  const clear = () => {
    window.clearTimeout(timer)
    timer = undefined
    flash.value = null
  }
  watch(
    () => {
      const v = q.value
      return [v?.id, v?.showSeq, v?.judgeSeq, v?.phase, v?.lockedKey, v?.judged] as const
    },
    (n, o) => {
      const v = q.value
      const sameQuestion = !!o && n[0] === o[0] && n[1] === o[1]
      const newJudge = !!v && !!v.judged && sameQuestion && n[2] !== o![2] && v.phase !== 'revealed'
      const age = v?.judgedAt ? Date.now() - v.judgedAt : Infinity
      if (newJudge && !booting.value && age < JUDGE_FLASH_MS) {
        window.clearTimeout(timer)
        flash.value = { key: `${v!.id}-${v!.judgeSeq}`, kind: v!.judged!, name: v!.judgedName }
        timer = window.setTimeout(clear, JUDGE_FLASH_MS - Math.max(0, age))
      } else {
        clear()
      }
    },
  )
  onBeforeUnmount(clear)
  return flash
}
