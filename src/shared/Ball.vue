<script setup lang="ts">
/** 立體號碼球：多層放射漸層（主色、暗部、環境反光、高光）＋白色號碼圓盤 */
const props = withDefaults(defineProps<{ n: number | null; size?: number; tone?: 'gold' | 'red' | 'green' }>(), { size: 360, tone: 'gold' })
const tones = {
  gold: ['#fff6c8', '#e8c34a', '#a67c12', '#3d2a03'],
  red: ['#ffb3bd', '#d0283f', '#7a0f1e', '#2a0308'],
  green: ['#b9f5d2', '#22935a', '#0b4a2b', '#021a0e'],
}
const c = tones[props.tone]
</script>
<template>
  <div class="ball" :style="{ width: `${size}px`, height: `${size}px`, '--a': c[0], '--b': c[1], '--c': c[2], '--d': c[3] }">
    <div class="disc"><span :style="{ fontSize: `${size * (n !== null && n >= 10 ? 0.34 : 0.4)}px` }">{{ n ?? '' }}</span></div>
    <div class="spec" />
  </div>
</template>
<style scoped>
.ball { position: relative; border-radius: 50%;
  background:
    radial-gradient(circle at 32% 26%, var(--a) 0%, rgba(255,255,255,0) 26%),
    radial-gradient(circle at 50% 50%, var(--b) 0%, var(--c) 62%, var(--d) 100%);
  box-shadow: inset -26px -34px 60px rgba(0,0,0,.55), inset 18px 20px 40px rgba(255,255,255,.18), 0 30px 60px rgba(0,0,0,.6), 0 0 80px rgba(212,175,55,.25); }
.disc { position: absolute; left: 22%; top: 22%; width: 56%; height: 56%; border-radius: 50%; background: radial-gradient(circle at 40% 35%, #ffffff, #f1ead8 70%, #cbbf9f); display: grid; place-items: center; box-shadow: inset 0 -6px 14px rgba(0,0,0,.25), 0 2px 4px rgba(0,0,0,.4); }
.disc span { font-family: var(--font-en); font-weight: 700; color: #1d1405; letter-spacing: 0; line-height: 1; transform: translateY(4%); font-variant-numeric: tabular-nums; }
.spec { position: absolute; left: 18%; top: 9%; width: 36%; height: 20%; border-radius: 50%; background: radial-gradient(ellipse at center, rgba(255,255,255,.85), rgba(255,255,255,0) 70%); transform: rotate(-22deg); }
</style>
