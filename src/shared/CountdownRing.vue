<script setup lang="ts">
import { computed } from 'vue'
import { fmtClock } from './useNow'
const props = withDefaults(defineProps<{ remaining: number; total: number; size?: number }>(), { size: 200 })
const frac = computed(() => (props.total > 0 ? Math.max(0, Math.min(1, props.remaining / props.total)) : 0))
const urgent = computed(() => props.remaining <= 10_000)
const C = 2 * Math.PI * 88
const text = computed(() => (props.remaining >= 60_000 ? fmtClock(props.remaining) : String(Math.ceil(props.remaining / 1000))))
</script>
<template>
  <div :class="['ring', { urgent, zero: remaining <= 0 }]" :style="{ width: `${size}px`, height: `${size}px` }">
    <svg viewBox="0 0 200 200">
      <circle cx="100" cy="100" r="88" fill="rgba(0,0,0,.55)" stroke="rgba(255,255,255,.12)" stroke-width="12" />
      <circle cx="100" cy="100" r="88" fill="none" :stroke="urgent ? '#ff5d6c' : '#f6e27a'" stroke-width="12" stroke-linecap="round" :stroke-dasharray="C" :stroke-dashoffset="C * (1 - frac)" transform="rotate(-90 100 100)" />
    </svg>
    <span :style="{ fontSize: `${size * (text.length > 2 ? 0.26 : 0.4)}px` }">{{ remaining <= 0 ? '時間到' : text }}</span>
  </div>
</template>
<style scoped>
.ring { position: relative; display: grid; place-items: center; filter: drop-shadow(0 10px 30px rgba(0,0,0,.6)); }
svg { position: absolute; inset: 0; width: 100%; height: 100%; }
svg circle:nth-child(2) { transition: stroke-dashoffset .25s linear; }
span { position: relative; font-weight: 900; color: #fff8e7; font-variant-numeric: tabular-nums; font-family: var(--font-en); }
.zero span { font-family: var(--font-zh); font-size: 44px !important; color: #ffb3bd; }
.urgent:not(.zero) { animation: pulse 1s ease-in-out infinite; }
@keyframes pulse { 50% { transform: scale(1.06); } }
</style>
