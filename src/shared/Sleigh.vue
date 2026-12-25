<script setup lang="ts">
/** 原創雪橇與馴鹿剪影（月光金邊）；opening-santa-sleigh.png 到貨後可經素材介面替換 */
import { assetUrl } from '@/assets-registry'
const img = assetUrl('opening.sleigh')
const deer = [0, 1, 2, 3]
</script>
<template>
  <img v-if="img" :src="img" class="sleigh-img" alt="" />
  <svg v-else class="sleigh" viewBox="0 0 900 260">
    <defs>
      <linearGradient id="rim" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff3b8" /><stop offset="1" stop-color="#d4af37" /></linearGradient>
      <linearGradient id="sl" x1="0" x2="1"><stop offset="0" stop-color="#5a0f1e" /><stop offset="1" stop-color="#a5172d" /></linearGradient>
    </defs>
    <g v-for="d in deer" :key="d" :transform="`translate(${520 + d * 92 - (d % 2) * 8}, ${110 - d * 16 + (d % 2) * 18})`"><g class="deer" :style="{ animationDelay: `${d * 0.12}s` }">
      <path d="M0 40 C 10 20, 60 18, 74 30 L 86 10 L 92 14 L 84 34 C 80 46, 70 52, 58 52 L 10 54 C 2 54, -4 48, 0 40 Z" fill="#1b0f08" stroke="url(#rim)" stroke-width="2.5" />
      <path d="M86 10 L 80 -14 M 86 10 L 96 -12 M 83 -2 L 74 -10 M 90 -4 L 102 -6" stroke="url(#rim)" stroke-width="3" fill="none" stroke-linecap="round" />
      <path d="M14 52 L 4 78 M 26 52 L 34 80 M 50 52 L 44 80 M 60 50 L 70 76" stroke="#1b0f08" stroke-width="6" stroke-linecap="round" />
      <circle v-if="d === 3" cx="94" cy="14" r="5" fill="#ff4d5e" />
    </g></g>
    <path d="M300 130 L 520 120 M 300 140 L 610 115" stroke="url(#rim)" stroke-width="2" opacity=".8" />
    <g class="sled">
      <path d="M90 120 C 90 70, 150 60, 200 80 L 300 92 C 320 140, 290 180, 230 182 L 120 182 C 96 180, 90 150, 90 120 Z" fill="url(#sl)" stroke="url(#rim)" stroke-width="4" />
      <path d="M60 210 L 300 210 C 340 210, 350 180, 330 170" stroke="url(#rim)" stroke-width="7" fill="none" stroke-linecap="round" />
      <path d="M120 182 L 110 210 M 260 182 L 270 210" stroke="url(#rim)" stroke-width="5" />
      <circle cx="170" cy="58" r="24" fill="#c8243c" stroke="url(#rim)" stroke-width="2" />
      <circle cx="170" cy="40" r="16" fill="#fff8e7" />
      <path d="M130 86 L 150 46 L 196 64 Z" fill="#c8243c" />
      <rect x="196" y="56" width="40" height="34" rx="4" fill="#1f8a55" stroke="url(#rim)" stroke-width="2" />
      <rect x="228" y="44" width="34" height="46" rx="4" fill="#c8243c" stroke="url(#rim)" stroke-width="2" />
    </g>
  </svg>
</template>
<style scoped>
.sleigh, .sleigh-img { width: 100%; height: 100%; display: block; overflow: visible; filter: drop-shadow(0 0 14px rgba(246, 226, 122, .45)); }
.deer { animation: gallop .5s ease-in-out infinite alternate; }
@keyframes gallop { from { transform: translateY(0); } to { transform: translateY(-6px); } }
</style>
