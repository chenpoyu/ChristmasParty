<script setup lang="ts">
/** 原創 SVG 聖誕老人（Gemini santa-character.png 到貨後可經素材介面替換） */
import { assetUrl } from '@/assets-registry'
const img = assetUrl('obj.santa')
</script>
<template>
  <img v-if="img" :src="img" class="santa-img" alt="" />
  <svg v-else class="santa" viewBox="0 0 400 520">
    <defs>
      <radialGradient id="coat" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#e2384f" /><stop offset=".6" stop-color="#a5172d" /><stop offset="1" stop-color="#4b0915" /></radialGradient>
      <radialGradient id="fur" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#ffffff" /><stop offset=".7" stop-color="#ece6da" /><stop offset="1" stop-color="#b9b0a0" /></radialGradient>
      <radialGradient id="skin" cx=".45" cy=".4" r=".6"><stop offset="0" stop-color="#ffd9c2" /><stop offset="1" stop-color="#d89b7d" /></radialGradient>
      <linearGradient id="buckle" x1="0" x2="1"><stop offset="0" stop-color="#7a5a10" /><stop offset=".5" stop-color="#fff3b8" /><stop offset="1" stop-color="#a8811e" /></linearGradient>
      <radialGradient id="sack" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#9a7a4a" /><stop offset="1" stop-color="#4a3418" /></radialGradient>
      <filter id="soft"><feGaussianBlur stdDeviation="1.2" /></filter>
    </defs>
    <ellipse cx="200" cy="505" rx="150" ry="14" fill="#000" opacity=".45" />
    <!-- 禮物袋 -->
    <path d="M300 250 C 380 240, 400 380, 360 440 C 330 480, 270 470, 262 420 C 250 340, 250 270, 300 250 Z" fill="url(#sack)" />
    <path d="M286 258 C 300 236, 330 232, 344 248" stroke="#d4af37" stroke-width="8" fill="none" stroke-linecap="round" />
    <!-- 腿與靴 -->
    <rect x="140" y="400" width="48" height="80" rx="10" fill="#7a1222" />
    <rect x="212" y="400" width="48" height="80" rx="10" fill="#7a1222" />
    <path d="M120 470 Q 120 448 150 452 L 192 456 L 192 492 L 124 494 Q 112 492 120 470 Z" fill="#141414" />
    <path d="M208 456 L 252 452 Q 282 448 282 470 Q 290 492 276 494 L 208 492 Z" fill="#141414" />
    <!-- 身體 -->
    <path d="M100 260 C 90 380, 110 430, 200 432 C 290 430, 310 380, 300 260 C 290 190, 110 190, 100 260 Z" fill="url(#coat)" />
    <rect x="186" y="230" width="28" height="200" fill="url(#fur)" />
    <path d="M102 410 Q 200 450 298 410 L 300 432 Q 200 470 100 432 Z" fill="url(#fur)" />
    <rect x="104" y="350" width="192" height="30" rx="6" fill="#1a1a1a" />
    <rect x="176" y="344" width="48" height="42" rx="6" fill="none" stroke="url(#buckle)" stroke-width="8" />
    <!-- 手臂（右手揮手） -->
    <g class="wave">
      <path d="M290 250 C 330 230, 350 180, 345 150" stroke="url(#coat)" stroke-width="44" stroke-linecap="round" fill="none" />
      <circle cx="345" cy="140" r="26" fill="#f4f0e6" />
      <circle cx="345" cy="132" r="22" fill="#1a1a1a" />
    </g>
    <path d="M110 260 C 80 300, 82 340, 110 360" stroke="url(#coat)" stroke-width="44" stroke-linecap="round" fill="none" />
    <circle cx="112" cy="366" r="22" fill="#1a1a1a" />
    <!-- 臉、鬍子、帽 -->
    <circle cx="200" cy="170" r="64" fill="url(#skin)" />
    <path d="M128 176 C 120 260, 170 300, 200 304 C 230 300, 280 260, 272 176 C 250 210, 150 210, 128 176 Z" fill="url(#fur)" />
    <path d="M160 196 Q 200 214 240 196 Q 228 222 200 220 Q 172 222 160 196 Z" fill="#fff" />
    <ellipse cx="200" cy="186" rx="13" ry="10" fill="#e98a7a" />
    <ellipse cx="178" cy="160" rx="6" ry="7" fill="#2b1a12" />
    <ellipse cx="222" cy="160" rx="6" ry="7" fill="#2b1a12" />
    <path d="M164 142 Q 178 132 192 142" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round" />
    <path d="M208 142 Q 222 132 236 142" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round" />
    <path d="M136 126 C 140 50, 230 20, 300 70 C 320 86, 318 110, 296 108 C 270 80, 230 76, 264 126 Z" fill="url(#coat)" />
    <rect x="128" y="112" width="148" height="30" rx="15" fill="url(#fur)" />
    <circle cx="306" cy="96" r="20" fill="url(#fur)" />
  </svg>
</template>
<style scoped>
.santa, .santa-img { width: 100%; height: 100%; display: block; filter: drop-shadow(0 0 30px rgba(255, 236, 170, 0.35)); }
.wave { transform-origin: 290px 250px; animation: wave 1.1s ease-in-out infinite alternate; }
@keyframes wave { from { transform: rotate(-6deg); } to { transform: rotate(10deg); } }
</style>
