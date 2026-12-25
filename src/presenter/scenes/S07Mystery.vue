<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue'
import type { PublicState } from '@/core/publicView'
import Backdrop from '@/shared/Backdrop.vue'
import Santa from '@/shared/Santa.vue'
import GiftBox from '@/shared/GiftBox.vue'
import { usePresenter } from '../ctx'

/** S07 隱藏任務：暗燈 → 懸念 → 聖誕老人登場 → 椅子底下 → 領取。座號只在 reveal 之後才進入公開快照。 */
const props = defineProps<{ pub: PublicState }>()
const { fx, booting } = usePresenter()
const m = computed(() => props.pub.mystery)
const ph = computed(() => m.value.phase)
const order = ['dark', 'suspense', 'santa', 'reveal', 'claiming']
const atLeast = (p: string) => order.indexOf(ph.value) >= order.indexOf(p)
const claimed = computed(() => new Set(m.value.claimedSeats ?? []))
const seats = computed(() => Array.from({ length: m.value.seatCount }, (_, i) => String(i + 1).padStart(2, '0')))
watch(
  ph,
  (p) => {
    if (booting.value) return
    if (p === 'santa') {
      fx.value?.setSnow(18)
      window.setTimeout(() => fx.value?.sparkle(1390, 560, 80, 300), 900)
      for (let i = 0; i < 10; i++) window.setTimeout(() => fx.value?.trail(1990 - i * 70, 560 + Math.sin(i) * 30, 6), 300 + i * 70)
    }
    if (p === 'reveal') {
      fx.value?.confetti(960, 1080, 160)
      fx.value?.firework(600, 300, '#a9f0c8')
      fx.value?.firework(1320, 300)
    }
  },
)
watch(
  () => m.value.claimedSeats?.length ?? 0,
  (n, o) => {
    if (n > o && !booting.value) fx.value?.sparkle(960, 760, 20, 300, '#c7f9d8')
  },
)
onBeforeUnmount(() => fx.value?.clear())
</script>

<template>
  <div :class="['scene', 's07', `ph-${ph}`]">
    <Backdrop scene-key="bg.S07" variant="night" scrim="center" :dim="ph === 'dark' ? 0.92 : ph === 'suspense' ? 0.6 : 0.05" />
    <div class="layer ui">
      <div :class="['spot', `sp-${ph}`]" />
      <div v-if="ph === 'dark'" class="dark-glow" />
      <p v-if="ph === 'suspense'" class="line suspense"><span class="l1 gold">你以為……</span><br /><span class="l2 gold">聖誕禮物已經發完了嗎？</span></p>
      <div v-if="ph === 'santa'" :key="'flash' + ph" class="flash" />
      <div v-if="atLeast('santa')" :class="['santa-wrap', { side: atLeast('reveal') }]"><Santa /></div>
      <p v-if="ph === 'santa'" class="line santa-line"><span class="l1 gold shimmer">聖誕老人</span><br /><span class="l2 gold shimmer">早就偷偷來過了！</span></p>
      <template v-if="atLeast('reveal')">
        <div class="reveal-head">
          <h1 class="gold shimmer">請看看你的椅子底下！</h1>
          <div class="down"><i /><i /><i /></div>
          <p class="shadow-text">每人一份綠色福袋・先別拆開喔</p>
        </div>
        <div class="gift-pos"><GiftBox tone="green" :size="250" /></div>
        <div v-if="ph === 'claiming' && m.claimedSeats" class="seats">
          <div v-for="(s, i) in seats" :key="s" :class="['seat', { ok: claimed.has(s) }]" :style="{ animationDelay: `${i * 0.05}s` }">
            <b>{{ s }}</b><small>{{ claimed.has(s) ? '已領' : '' }}</small>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.dark-glow { position: absolute; left: 50%; top: 50%; width: 600px; height: 600px; margin: -300px; border-radius: 50%; background: radial-gradient(circle, rgba(255, 236, 170, .12), rgba(0, 0, 0, 0) 70%); animation: breathe 3s ease-in-out infinite alternate; }
@keyframes breathe { from { transform: scale(.8); opacity: .5; } to { transform: scale(1.1); opacity: 1; } }
.spot { position: absolute; inset: -20%; pointer-events: none; transition: opacity 1s, background-position 1.5s cubic-bezier(.5, 0, .2, 1);
  background: radial-gradient(circle 360px at var(--kw-spot-x, 50%) var(--kw-spot-y, 50%), rgba(255, 240, 200, .16), rgba(255, 240, 200, .05) 55%, rgba(0, 0, 0, .55) 100%); opacity: 0; }
.sp-dark { opacity: 1; animation: search 7s ease-in-out infinite; }
.sp-suspense { opacity: 1; --kw-spot-x: 50%; --kw-spot-y: 45%; }
.sp-santa { opacity: 1; animation: toSanta 1.4s cubic-bezier(.5, 0, .2, 1) both; }
@property --kw-spot-x { syntax: '<percentage>'; inherits: false; initial-value: 50%; }
@property --kw-spot-y { syntax: '<percentage>'; inherits: false; initial-value: 50%; }
@keyframes search { 0% { --kw-spot-x: 25%; --kw-spot-y: 60%; } 33% { --kw-spot-x: 70%; --kw-spot-y: 40%; } 66% { --kw-spot-x: 45%; --kw-spot-y: 70%; } 100% { --kw-spot-x: 25%; --kw-spot-y: 60%; } }
@keyframes toSanta { from { --kw-spot-x: 50%; --kw-spot-y: 45%; } to { --kw-spot-x: 72%; --kw-spot-y: 52%; } }
.flash { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(circle at 72% 50%, rgba(255, 248, 231, .9), rgba(255, 248, 231, 0) 60%); animation: flash 1.1s ease-out both; }
@keyframes flash { 0% { opacity: 0; } 15% { opacity: 1; } 100% { opacity: 0; } }
.down { display: flex; flex-direction: column; align-items: center; margin-top: 4px; height: 0; overflow: visible; position: relative; }
.down i { width: 34px; height: 34px; border-right: 6px solid #f6e27a; border-bottom: 6px solid #f6e27a; transform: rotate(45deg); margin-top: -8px; opacity: 0; animation: chev 1.6s ease-in-out infinite; }
.down i:nth-child(2) { animation-delay: .2s; }
.down i:nth-child(3) { animation-delay: .4s; }
@keyframes chev { 0%, 100% { opacity: 0; } 50% { opacity: 1; } }
.l1, .l2 { display: inline-block; animation: rise 1.4s ease-out both; }
.suspense .l2 { animation-delay: 1.5s; }
.santa-line .l1 { animation-delay: .7s; }
.santa-line .l2 { animation-delay: 1.4s; }
.line { position: absolute; left: 0; right: 0; text-align: center; font-weight: 900; margin: 0; }
.suspense { top: 360px; font-size: 110px; line-height: 1.3; }
@keyframes rise { from { opacity: 0; transform: translateY(40px); filter: blur(10px); } to { opacity: 1; transform: none; filter: none; } }
.santa-wrap { position: absolute; left: 1080px; top: 230px; width: 620px; height: 800px; animation: santaIn 1.6s cubic-bezier(.2, 1.2, .4, 1) both; transition: all 1s ease; }
.santa-wrap.side { left: 1400px; top: 380px; width: 440px; height: 570px; }
@keyframes santaIn { from { transform: translateX(900px) rotate(8deg); opacity: 0; } to { transform: none; opacity: 1; } }
.santa-line { top: 360px; left: 80px; right: auto; width: 1100px; font-size: 104px; line-height: 1.3; }
.reveal-head { position: absolute; left: 0; right: 0; top: 60px; text-align: center; }
.reveal-head .down { position: absolute; left: 0; right: 0; top: 140px; }
.reveal-head h1 { margin: 0; font-size: 110px; font-weight: 900; animation: rise 1s ease-out both; }
.reveal-head p { margin: 6px 0 0; font-size: 46px; color: #fff8e7; font-weight: 700; }
.gift-pos { position: absolute; left: 110px; top: 470px; animation: rise 1s .3s ease-out both; }
.seats { position: absolute; left: 470px; top: 330px; width: 920px; display: grid; grid-template-columns: repeat(5, 1fr); gap: 20px; }
.seat { height: 170px; border-radius: 24px; display: flex; flex-direction: column; align-items: center; justify-content: center; background: linear-gradient(180deg, rgba(20, 40, 76, .9), rgba(8, 16, 36, .9)); border: 3px solid rgba(212, 175, 55, .45); box-shadow: 0 14px 30px rgba(0, 0, 0, .5); transition: all .5s; animation: seatIn .5s cubic-bezier(.2, 1.3, .4, 1) both; }
@keyframes seatIn { from { opacity: 0; transform: scale(.6); } to { opacity: 1; transform: none; } }
.seat b { font-size: 80px; font-family: var(--font-en); color: #fff8e7; line-height: 1; }
.seat small { font-size: 30px; color: #c7f9d8; min-height: 36px; font-weight: 800; }
.seat.ok { background: linear-gradient(180deg, #1f8a55, #0b4a2b); border-color: #86efac; box-shadow: 0 0 30px rgba(134, 239, 172, .45); animation: seatOk .6s cubic-bezier(.2, 1.5, .4, 1); }
.seat.ok small::before { content: '✔ '; }
@keyframes seatOk { 0% { transform: rotateY(90deg); } 100% { transform: none; } }
</style>
