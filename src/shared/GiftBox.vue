<script setup lang="ts">
/**
 * 立體禮盒：盒身正面＋側面＋盒蓋分離（D8 可替換為 Gemini 盒身/盒蓋圖片）。
 * open=true 時盒蓋上掀並放出光束。
 */
withDefaults(defineProps<{ tone: 'red' | 'green'; size?: number; open?: boolean; glow?: boolean; instant?: boolean }>(), { size: 360, open: false, glow: true, instant: false })
</script>
<template>
  <div :class="['gift', tone, { open, instant }]" :style="{ '--s': `${size}px` }">
    <div class="beam" />
    <div class="rays" />
    <div class="body">
      <div class="inner" />
      <div class="front"><div class="rib v" /><div class="rib h" /><div class="pattern" /></div>
      <div class="side" />
    </div>
    <div class="lid">
      <div class="lid-front"><div class="rib v" /></div>
      <div class="lid-top"><div class="rib v top" /><div class="rib h top" /></div>
      <svg class="bow" viewBox="0 0 200 110">
        <defs><linearGradient id="bowg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff3b8" /><stop offset=".5" stop-color="#d4af37" /><stop offset="1" stop-color="#7a5a10" /></linearGradient></defs>
        <path d="M100 70 C 60 10, 0 10, 18 58 C 28 84, 70 82, 100 70 Z" fill="url(#bowg)" stroke="#6e5212" stroke-width="2" />
        <path d="M100 70 C 140 10, 200 10, 182 58 C 172 84, 130 82, 100 70 Z" fill="url(#bowg)" stroke="#6e5212" stroke-width="2" />
        <path d="M100 72 L 76 108 L 92 104 L 100 78 L 108 104 L 124 108 Z" fill="url(#bowg)" stroke="#6e5212" stroke-width="2" />
        <ellipse cx="100" cy="70" rx="15" ry="13" fill="url(#bowg)" stroke="#6e5212" stroke-width="2" />
      </svg>
    </div>
  </div>
</template>
<style scoped>
.gift { --w: var(--s); position: relative; width: calc(var(--w) * 1.12); height: calc(var(--w) * 1.25); }
.red { --m1: #c8243c; --m2: #8a1326; --m3: #4b0915; --pt: rgba(255,210,120,.13); }
.green { --m1: #1f8a55; --m2: #0f5a35; --m3: #062e1a; --pt: rgba(255,230,150,.12); }
.body { position: absolute; left: 0; bottom: 0; width: var(--w); height: calc(var(--w) * 0.82); }
.front { position: absolute; inset: 0; background: linear-gradient(100deg, var(--m1), var(--m2) 70%, var(--m3)); box-shadow: inset 0 -30px 60px rgba(0,0,0,.45), inset 0 20px 30px rgba(255,255,255,.08), 0 30px 50px rgba(0,0,0,.55); border-radius: 6px; overflow: hidden; }
.pattern { position: absolute; inset: 0; background-image: radial-gradient(circle, var(--pt) 2px, transparent 3px); background-size: 34px 34px; }
.side { position: absolute; left: 100%; top: calc(var(--w) * -0.06); width: calc(var(--w) * 0.12); height: 100%; background: linear-gradient(180deg, var(--m3), #000); transform: skewY(-30deg); transform-origin: 0 100%; filter: brightness(.8); }
.rib { position: absolute; background: linear-gradient(90deg, #6e5212, #f6e27a 40%, #d4af37 60%, #7a5a10); z-index: 1; }
.rib.v { left: 50%; top: 0; bottom: 0; width: 13%; transform: translateX(-50%); }
.rib.h { left: 0; right: 0; top: 46%; height: 13%; background: linear-gradient(180deg, #6e5212, #f6e27a 40%, #d4af37 60%, #7a5a10); }
.lid { position: absolute; left: calc(var(--w) * -0.04); bottom: calc(var(--w) * 0.8); width: calc(var(--w) * 1.08); height: calc(var(--w) * 0.2); transform-origin: 10% 100%; z-index: 3; }
.lid-front { position: absolute; inset: 0; background: linear-gradient(100deg, var(--m1), var(--m2) 70%, var(--m3)); border-radius: 6px; box-shadow: 0 10px 20px rgba(0,0,0,.45), inset 0 8px 14px rgba(255,255,255,.12); overflow: hidden; }
.lid-top { position: absolute; left: 6%; right: -6%; bottom: 100%; height: 28%; background: linear-gradient(180deg, var(--m1), var(--m2)); transform: skewX(-40deg); transform-origin: 0 100%; border-radius: 4px 4px 0 0; overflow: hidden; }
.rib.top.v { width: 13%; }
.rib.top.h { display: none; }
.bow { position: absolute; left: 50%; bottom: 82%; width: 58%; transform: translateX(-50%); filter: drop-shadow(0 6px 10px rgba(0,0,0,.5)); }
/* 開蓋（0.9s）：先蓄力抖動，再上掀；以 animation 實作，元件剛掛載即為 open 也會播放 */
.open .lid { transform: translate(-38%, -6%) rotate(-22deg); animation: lidOpen 1.15s cubic-bezier(.3, 1.2, .5, 1) both; }
@keyframes lidOpen {
  0% { transform: none; } 8% { transform: translateY(-3%) rotate(1.5deg); } 16% { transform: translateY(-1%) rotate(-1.5deg); } 24% { transform: translateY(-4%) rotate(1deg); }
  100% { transform: translate(-38%, -6%) rotate(-22deg); } }
.open .body { animation: jolt .35s .22s ease-out both; }
@keyframes jolt { 0% { transform: none; } 40% { transform: scaleY(.96) scaleX(1.02); } 100% { transform: none; } }
.inner { position: absolute; left: 4%; right: 4%; top: -4%; height: 16%; border-radius: 50%; background: radial-gradient(ellipse, rgba(255, 246, 200, .95), rgba(246, 226, 122, .3) 55%, rgba(0, 0, 0, 0) 75%); opacity: 0; z-index: 2; }
.open .inner { animation: fadeIn .6s .3s ease-out both; }
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
.rays { position: absolute; left: 50%; bottom: calc(var(--w) * 0.85); width: calc(var(--w) * 2.4); height: calc(var(--w) * 2.4); margin-left: calc(var(--w) * -1.2); margin-bottom: calc(var(--w) * -1.2); border-radius: 50%; opacity: 0; pointer-events: none; mix-blend-mode: screen;
  background: repeating-conic-gradient(from 0deg, rgba(255, 236, 170, .28) 0 5deg, rgba(255, 236, 170, 0) 5deg 15deg);
  -webkit-mask-image: radial-gradient(circle, #000 8%, transparent 60%); mask-image: radial-gradient(circle, #000 8%, transparent 60%); }
.open .rays { animation: fadeIn .8s .45s ease-out both, spin 24s linear infinite; }
@keyframes spin { to { rotate: 360deg; } }
.instant .lid, .instant .body, .instant .inner, .instant .rays, .instant .beam { animation-duration: 0s !important; animation-delay: 0s !important; transition: none !important; }
.beam { position: absolute; left: 50%; bottom: calc(var(--w) * 0.8); width: calc(var(--w) * 1.6); height: calc(var(--w) * 2.6); transform: translateX(-50%) scaleY(0); transform-origin: 50% 100%; background: radial-gradient(ellipse at 50% 100%, rgba(255,243,184,.95), rgba(246,226,122,.45) 30%, rgba(246,226,122,0) 70%); clip-path: polygon(38% 100%, 62% 100%, 100% 0, 0 0); mix-blend-mode: screen; z-index: 2; filter: blur(4px); }
.open .beam { transform: translateX(-50%) scaleY(1); animation: beamUp .9s .3s cubic-bezier(.2, .9, .3, 1) both; }
@keyframes beamUp { from { transform: translateX(-50%) scaleY(0); opacity: 0; } 40% { opacity: 1; } to { transform: translateX(-50%) scaleY(1); } }
</style>
