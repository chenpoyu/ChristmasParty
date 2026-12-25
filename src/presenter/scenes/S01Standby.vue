<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import type { PublicState } from '@/core/publicView'
import Backdrop from '@/shared/Backdrop.vue'
import { fmtClock } from '@/shared/useNow'
import { usePresenter } from '../ctx'
import { EVENT_DATA } from '@/core/runtime'

const { fx, now } = usePresenter()
const cfg = EVENT_DATA.config
// 待機倒數：目標時間由 Host 權威狀態決定（延後 5 分鐘）；未設定時為當日 12:00。倒數歸零不會自動開始。
const props = defineProps<{ pub: PublicState }>()
const toNoon = computed(() => {
  const d = new Date(now.value)
  const noon = new Date(d)
  noon.setHours(12, 0, 0, 0)
  return (props.pub.standby?.targetAt ?? noon.getTime()) - d.getTime()
})
onMounted(() => fx.value?.setSnow(14))
onBeforeUnmount(() => fx.value?.clear())
</script>

<template>
  <div class="scene s01">
    <Backdrop scene-key="bg.S01" variant="aurora" scrim="left" drift />
    <div class="layer obj"><i class="bloom" /></div>
    <div class="layer ui center">
      <div class="en small gold">MERRY CHRISTMAS</div>
      <h1 class="title gold shimmer">{{ cfg.title }}</h1>
      <i class="rule" />
      <p class="tag shadow-text">{{ cfg.tagline }}</p>
      <div class="when shadow-text">
        <span>2026・12・24</span><span class="dot">✦</span><span>12:00 – 13:00</span>
      </div>
      <div v-if="toNoon > 0 && toNoon < 3 * 3600_000" class="count glass">
        <small>距離開場</small><b>{{ fmtClock(toNoon) }}</b>
      </div>
      <p v-else class="soon shadow-text">活動即將開始，請稍候</p>
    </div>
  </div>
</template>

<style scoped>
.center { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 10px; right: auto; width: 1180px; left: 40px; }
.small { font-size: 34px; letter-spacing: .3em; }
.center > * { animation: rise 1.2s ease-out both; }
.center > :nth-child(2) { animation-delay: .15s; }
.center > :nth-child(3) { animation-delay: .35s; }
.center > :nth-child(n + 4) { animation-delay: .5s; }
@keyframes rise { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: none; } }
.rule { display: block; width: 520px; height: 2px; margin: 6px 0 8px; background: linear-gradient(90deg, transparent, #d4af37 30%, #fff3b8 50%, #d4af37 70%, transparent); }
/* 樹燈暖光呼吸 */
.bloom { position: absolute; left: 1180px; top: 120px; width: 620px; height: 820px; border-radius: 50%; mix-blend-mode: screen; pointer-events: none;
  background: radial-gradient(ellipse, rgba(255, 210, 120, .16), rgba(255, 210, 120, 0) 65%); animation: breathe 5s ease-in-out infinite alternate; }
@keyframes breathe { from { opacity: .5; transform: scale(.96); } to { opacity: 1; transform: scale(1.03); } }
.title { margin: 0; font-size: 116px; font-weight: 900; letter-spacing: 0.06em; line-height: 1.15; }
.tag { margin: 0; font-size: 52px; font-weight: 700; letter-spacing: 0.12em; color: #fff8e7; }
.when { font-size: 40px; color: #fde68a; display: flex; gap: 22px; margin-top: 8px; font-weight: 700; }
.dot { color: #d4af37; }
.count { margin-top: 36px; padding: 18px 56px; display: flex; gap: 26px; align-items: baseline; }
.count small { font-size: 34px; color: #e2e8f0; }
.count b { font-size: 76px; font-family: var(--font-en); color: #f6e27a; font-variant-numeric: tabular-nums; }
.soon { margin-top: 36px; font-size: 40px; color: #e2e8f0; }
</style>
