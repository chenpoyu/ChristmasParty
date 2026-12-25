<script setup lang="ts">
/**
 * 程式繪製舞台（D10 備援）：深聖誕綠＋香檳金＋劇院燈光。
 * variant：stage（Bingo 綜藝舞台）、aurora（極光夜空）、theater（劇院布幕）、studio、night
 */
import { computed } from 'vue'
const props = defineProps<{ variant: 'aurora' | 'stage' | 'theater' | 'studio' | 'night' }>()
/** Gate 2.1（9.3）：只在 S04 的 stage 舞台把金色拱門降到標題下方；studio（S05／S06 備援）維持 Gate 2 原樣 */
const low = computed(() => props.variant === 'stage')
const beams = [
  { x: 330, r: 18, d: 0 },
  { x: 640, r: 8, d: 1.2 },
  { x: 960, r: 0, d: 0.6 },
  { x: 1280, r: -8, d: 1.8 },
  { x: 1590, r: -18, d: 0.3 },
]
const bulbs = Array.from({ length: 34 }, (_, i) => i)
</script>

<template>
  <div :class="['proc', variant]">
    <div class="sky" />
    <svg v-if="variant === 'aurora' || variant === 'night'" class="aurora" viewBox="0 0 1920 1080" preserveAspectRatio="none">
      <defs>
        <linearGradient id="au1" x1="0" x2="1"><stop offset="0" stop-color="#1fd8a0" stop-opacity="0" /><stop offset=".4" stop-color="#2ee6a6" stop-opacity=".55" /><stop offset=".7" stop-color="#57b8ff" stop-opacity=".35" /><stop offset="1" stop-color="#7b5cff" stop-opacity="0" /></linearGradient>
        <filter id="blur40"><feGaussianBlur stdDeviation="38" /></filter>
      </defs>
      <path class="ribbon r1" d="M-100 420 C 300 260, 620 520, 980 330 S 1600 180, 2050 360" stroke="url(#au1)" stroke-width="120" fill="none" filter="url(#blur40)" />
      <path class="ribbon r2" d="M-100 300 C 380 160, 700 380, 1060 220 S 1650 90, 2050 250" stroke="url(#au1)" stroke-width="70" fill="none" filter="url(#blur40)" opacity=".7" />
    </svg>

    <template v-if="variant === 'stage' || variant === 'studio'">
      <svg class="arches" viewBox="0 0 1920 1080" preserveAspectRatio="none">
        <defs>
          <linearGradient id="goldLine" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff3b8" /><stop offset=".45" stop-color="#d4af37" /><stop offset="1" stop-color="#6e5212" /></linearGradient>
          <radialGradient id="wall" cx=".5" cy=".45" r=".7"><stop offset="0" stop-color="#145a43" /><stop offset=".55" stop-color="#0b3326" /><stop offset="1" stop-color="#04150f" /></radialGradient>
        </defs>
        <rect x="0" y="0" width="1920" height="820" fill="url(#wall)" />
        <path :d="low ? 'M120 820 L120 440 Q120 192 960 182 Q1800 192 1800 440 L1800 820' : 'M120 820 L120 420 Q120 120 960 110 Q1800 120 1800 420 L1800 820'" fill="none" stroke="url(#goldLine)" stroke-width="16" />
        <path :d="low ? 'M230 820 L230 470 Q240 262 960 252 Q1680 262 1690 470 L1690 820' : 'M230 820 L230 450 Q240 210 960 200 Q1680 210 1690 450 L1690 820'" fill="none" stroke="url(#goldLine)" stroke-width="6" opacity=".8" />
        <path d="M420 820 L420 520 Q440 330 960 320 Q1480 330 1500 520 L1500 820" fill="none" stroke="url(#goldLine)" stroke-width="4" opacity=".55" />
        <g opacity=".9">
          <circle v-for="i in bulbs" :key="i" :cx="960 + Math.cos(Math.PI - (i / 33) * Math.PI) * 840" :cy="low ? 440 - Math.sin((i / 33) * Math.PI) * 250 : 420 - Math.sin((i / 33) * Math.PI) * 300" r="7" fill="#fff3c4" class="bulb" :style="{ animationDelay: `${(i % 6) * 0.25}s` }" />
        </g>
      </svg>
    </template>

    <div v-if="variant === 'theater'" class="curtains"><div class="c l" /><div class="c r" /><div class="valance" /></div>

    <div v-if="variant !== 'night'" class="beams">
      <div v-for="(b, i) in beams" :key="i" class="beam" :style="{ left: `${b.x}px`, '--r': `${b.r}deg`, animationDelay: `${b.d}s` }" />
    </div>
    <div v-if="variant !== 'aurora' && variant !== 'night'" class="floor">
      <div class="reflect" />
      <svg viewBox="0 0 1920 260" preserveAspectRatio="none"><g stroke="#d4af37" stroke-opacity=".18" stroke-width="2"><line v-for="i in 13" :key="i" :x1="960 + (i - 7) * 90" y1="0" :x2="960 + (i - 7) * 330" y2="260" /><line x1="0" y1="60" x2="1920" y2="60" /><line x1="0" y1="140" x2="1920" y2="140" /></g></svg>
    </div>
    <div class="vignette" />
  </div>
</template>

<style scoped>
.proc { position: absolute; inset: 0; overflow: hidden; background: #050912; }
.sky { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 30%, #13305a 0%, #0b132b 45%, #03060f 100%); }
.stage .sky, .studio .sky { background: radial-gradient(ellipse at 50% 40%, #0e3b2e 0%, #082419 50%, #020a07 100%); }
.theater .sky { background: radial-gradient(ellipse at 50% 40%, #2a0c14 0%, #12060a 60%, #000 100%); }
.aurora { position: absolute; inset: 0; width: 100%; height: 100%; mix-blend-mode: screen; }
.ribbon { animation: sway 14s ease-in-out infinite alternate; transform-origin: 50% 40%; }
.r2 { animation-duration: 19s; animation-direction: alternate-reverse; }
@keyframes sway { from { transform: translateX(-60px) skewX(-4deg); } to { transform: translateX(60px) skewX(4deg); } }
.arches { position: absolute; inset: 0; width: 100%; height: 100%; }
.bulb { animation: twinkle 1.6s ease-in-out infinite alternate; filter: drop-shadow(0 0 8px #ffd76a); }
@keyframes twinkle { from { opacity: .45; } to { opacity: 1; } }
.beams { position: absolute; inset: 0; mix-blend-mode: screen; }
.beam { position: absolute; top: -60px; width: 260px; height: 1000px; margin-left: -130px; transform-origin: 50% 0; transform: rotate(var(--r));
  background: linear-gradient(180deg, rgba(255, 236, 170, 0.55), rgba(255, 236, 170, 0.12) 55%, rgba(255, 236, 170, 0) 85%);
  clip-path: polygon(44% 0, 56% 0, 100% 100%, 0 100%); filter: blur(6px); animation: beam 7s ease-in-out infinite alternate; opacity: .75; }
@keyframes beam { from { transform: rotate(calc(var(--r) - 6deg)); } to { transform: rotate(calc(var(--r) + 6deg)); } }
.floor { position: absolute; left: 0; right: 0; bottom: 0; height: 260px; background: linear-gradient(180deg, #0a1a14 0%, #020605 100%); border-top: 2px solid rgba(212, 175, 55, 0.45); }
.theater .floor { background: linear-gradient(180deg, #2a1a0e, #0a0603); }
.floor svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.reflect { position: absolute; left: 50%; top: 10px; width: 1200px; height: 160px; margin-left: -600px; background: radial-gradient(ellipse at center, rgba(255, 228, 150, 0.28), rgba(0, 0, 0, 0) 70%); }
.curtains .c { position: absolute; top: 0; bottom: 0; width: 330px; background: repeating-linear-gradient(90deg, #4b0f1d 0 40px, #7a1f31 40px 70px, #3a0a15 70px 110px); box-shadow: inset -40px 0 80px #000; }
.curtains .l { left: 0; }
.curtains .r { right: 0; transform: scaleX(-1); }
.valance { position: absolute; left: 0; right: 0; top: 0; height: 120px; background: linear-gradient(180deg, #5a1424, #2a0810); border-bottom: 6px solid #d4af37; }
.vignette { position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgba(0, 0, 0, 0) 55%, rgba(0, 0, 0, 0.65) 100%); pointer-events: none; }
</style>
