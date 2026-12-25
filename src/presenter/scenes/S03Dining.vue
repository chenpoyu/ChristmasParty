<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import type { PublicState } from '@/core/publicView'
import Backdrop from '@/shared/Backdrop.vue'
import { usePresenter } from '../ctx'
defineProps<{ pub: PublicState }>()
const { fx } = usePresenter()
onMounted(() => fx.value?.setSnow(10))
onBeforeUnmount(() => fx.value?.clear())
</script>
<template>
  <div class="scene">
    <Backdrop scene-key="bg.S03" variant="theater" scrim="left" drift />
    <!-- 壁爐火光與燭光微閃（對應正式背景壁爐位置；備援背景時也只是柔和暖光） -->
    <div class="layer obj"><i class="fire" /><i class="candle c1" /><i class="candle c2" /></div>
    <div class="layer ui">
      <div class="head">
        <div class="en kicker">MERRY CHRISTMAS</div>
        <h1 class="gold">聖誕暖心午宴</h1>
        <i class="rule" />
        <p class="shadow-text">祝大家用餐愉快</p>
      </div>
    </div>
  </div>
</template>
<style scoped>
.head { position: absolute; left: 110px; top: 96px; }
.head > * { animation: rise 1.2s ease-out both; }
.head > :nth-child(2) { animation-delay: .15s; }
.head > :nth-child(n + 3) { animation-delay: .35s; }
@keyframes rise { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: none; } }
.kicker { font-size: 34px; color: #f6e27a; letter-spacing: .3em; }
h1 { margin: 4px 0 0; font-size: 110px; font-weight: 900; letter-spacing: .08em; }
.rule { display: block; width: 420px; height: 2px; margin: 14px 0 12px; background: linear-gradient(90deg, #d4af37, #fff3b8 40%, transparent); }
p { margin: 0; font-size: 46px; color: #fff8e7; font-weight: 700; letter-spacing: .1em; }
.fire { position: absolute; left: 1440px; top: 520px; width: 540px; height: 520px; border-radius: 50%; mix-blend-mode: screen; pointer-events: none;
  background: radial-gradient(ellipse, rgba(255, 150, 60, .28), rgba(255, 120, 40, 0) 62%); animation: flicker 2.3s steps(1) infinite, sway 4s ease-in-out infinite alternate; }
@keyframes flicker { 0% { opacity: .75; } 13% { opacity: .95; } 27% { opacity: .8; } 41% { opacity: 1; } 58% { opacity: .7; } 72% { opacity: .9; } 86% { opacity: .82; } }
@keyframes sway { from { transform: scale(.97) translateX(-6px); } to { transform: scale(1.04) translateX(6px); } }
.candle { position: absolute; width: 120px; height: 120px; border-radius: 50%; mix-blend-mode: screen; pointer-events: none; background: radial-gradient(circle, rgba(255, 210, 140, .4), rgba(255, 210, 140, 0) 65%); animation: flicker 1.7s steps(1) infinite; }
.c1 { left: 1440px; top: 230px; }
.c2 { left: 1740px; top: 220px; animation-delay: -.6s; }
</style>
