import { onBeforeUnmount, onMounted, ref } from 'vue'

/** 以 rAF 或間隔更新的現在時間（毫秒）。顯示用；權威時間仍以快照中的時間戳計算。 */
export function useNow(intervalMs = 200) {
  const now = ref(Date.now())
  let id: number | undefined
  onMounted(() => {
    id = window.setInterval(() => (now.value = Date.now()), intervalMs)
  })
  onBeforeUnmount(() => window.clearInterval(id))
  return now
}

export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(s / 60)
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export const SCENE_NAMES: Record<string, string> = {
  S01: '待機',
  S02: '電影級開場',
  S03: '聖誕暖心午宴',
  S04: '叮叮噹・好運連線',
  S05: '聖誕密碼・注音積分戰',
  S06: '歡樂聖誕・知識搶答王',
  S07: '聖誕老人偷偷來過',
  S08: '聖誕福袋大揭曉',
  S09: '留住歡樂聖誕時光',
}
