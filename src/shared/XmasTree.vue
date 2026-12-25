<script setup lang="ts">
/** 程式繪製聖誕樹；lit 0–1 控制燈串由下往上點亮 */
const props = withDefaults(defineProps<{ lit?: number; star?: number }>(), { lit: 1, star: 1 })
const tiers = [
  { y: 120, w: 150, h: 170 },
  { y: 220, w: 230, h: 200 },
  { y: 330, w: 310, h: 230 },
  { y: 450, w: 390, h: 250 },
]
// 燈泡位置（由下往上排序）
const bulbs: { x: number; y: number; c: string; i: number }[] = []
const colors = ['#ffe9a3', '#ffd25e', '#ff9b9b', '#fff6d6', '#a9f0c8']
let k = 0
for (let row = 0; row < 12; row++) {
  const y = 690 - row * 46
  const half = 30 + (row < 12 ? (12 - row) * 15 : 0)
  for (let j = 0; j < 7 - Math.floor(row / 2); j++) {
    const x = 250 - half + ((j + 0.5 + (row % 2) * 0.5) / (7 - Math.floor(row / 2))) * half * 2
    bulbs.push({ x, y: y + Math.sin(j * 1.7 + row) * 10, c: colors[(k++ * 7) % colors.length], i: row })
  }
}
const on = (b: { i: number }) => props.lit >= (b.i + 1) / 12
</script>
<template>
  <svg class="tree" viewBox="0 0 500 800">
    <defs>
      <linearGradient id="needle" x1="0" x2="1"><stop offset="0" stop-color="#0a3a24" /><stop offset=".45" stop-color="#1c6b43" /><stop offset="1" stop-color="#062417" /></linearGradient>
      <radialGradient id="bulbGlow"><stop offset="0" stop-color="#fff" /><stop offset=".3" stop-color="#ffe9a3" /><stop offset="1" stop-color="#ffd25e" stop-opacity="0" /></radialGradient>
      <linearGradient id="trunk" x1="0" x2="1"><stop offset="0" stop-color="#3b2412" /><stop offset=".5" stop-color="#6a4322" /><stop offset="1" stop-color="#2a170a" /></linearGradient>
      <linearGradient id="garland" x1="0" x2="1"><stop offset="0" stop-color="#7a5a10" /><stop offset=".5" stop-color="#f6e27a" /><stop offset="1" stop-color="#a8811e" /></linearGradient>
    </defs>
    <rect x="225" y="690" width="50" height="80" fill="url(#trunk)" />
    <path v-for="(t, i) in tiers" :key="i" :d="`M250 ${t.y - 80} L ${250 + t.w / 2} ${t.y + t.h - 60} Q 250 ${t.y + t.h - 30} ${250 - t.w / 2} ${t.y + t.h - 60} Z`" fill="url(#needle)" stroke="#0b4a2b" stroke-width="2" />
    <path d="M120 600 Q 250 650 380 590 M150 470 Q 250 515 350 465 M175 350 Q 250 390 325 345 M195 245 Q 250 270 300 240" stroke="url(#garland)" stroke-width="5" fill="none" opacity=".9" />
    <g v-for="(b, i) in bulbs" :key="i" :class="['b', { on: on(b) }]" :style="{ animationDelay: `${(i % 9) * 0.21}s` }">
      <circle :cx="b.x" :cy="b.y" r="18" fill="url(#bulbGlow)" class="halo" />
      <circle :cx="b.x" :cy="b.y" r="5" :fill="b.c" />
    </g>
    <g class="star" :style="{ opacity: star }">
      <circle cx="250" cy="40" r="60" fill="url(#bulbGlow)" opacity=".8" />
      <path d="M250 0 L262 30 L295 32 L269 52 L278 84 L250 66 L222 84 L231 52 L205 32 L238 30 Z" fill="#f6e27a" stroke="#fff3b8" stroke-width="3" />
    </g>
  </svg>
</template>
<style scoped>
.tree { width: 100%; height: 100%; display: block; overflow: visible; }
.b { opacity: .18; transition: opacity .5s; }
.b .halo { opacity: 0; }
.b.on { opacity: 1; }
.b.on .halo { opacity: .85; animation: tw 1.8s ease-in-out infinite alternate; }
@keyframes tw { from { opacity: .35; } to { opacity: .95; } }
.star { transform-origin: 250px 40px; transition: transform .6s; }
</style>
