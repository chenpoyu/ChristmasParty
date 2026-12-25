<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { PublicState } from '@/core/publicView'
import Backdrop from '@/shared/Backdrop.vue'
import BingoMachine from '@/shared/BingoMachine.vue'
import Ball from '@/shared/Ball.vue'
import { usePresenter } from '../ctx'

/**
 * S04 叮叮噹・好運連線（D10 程式繪製舞台，可由 bg.S04 素材替換）。
 * 號碼由 Host 抽出並保存；投影只演出 pending（搖獎）→ 出球飛入 → 揭號。
 * 快速模式：搖獎與飛行時間同步縮短（由 Host 的 rollMs 決定），不增加主持時間。
 * 版面依設計交接：左抽球機約 28%、中央當前號球約 32%、右號碼板約 40%。
 */
const props = defineProps<{ pub: PublicState }>()
const { now, fx, booting, frozen } = usePresenter()
const b = computed(() => props.pub.bingo)
const drawn = computed(() => new Set(b.value.drawn))
const rolling = computed(() => !!b.value.pending && now.value - b.value.pending.createdAt < b.value.pending.rollMs)
const showNum = computed(() => {
  const p = b.value.pending
  if (p) return rolling.value ? null : p.number
  return b.value.drawn.at(-1) ?? null
})
const ballKey = computed(() => (b.value.pending ? b.value.pending.drawId : b.value.lastDrawId ?? 'none'))
const history = computed(() => b.value.drawn.slice(-7, -1).reverse())
const tone = (n: number) => (['gold', 'red', 'green'] as const)[n % 3]
const flyMs = computed(() => (b.value.fastMode ? 420 : 820))
// 「核對中」只在真的核對時顯示：名額已滿或抽籤畫面開啟時不顯示
const showChecking = computed(() => b.value.paused && b.value.pauseReason === 'check' && b.value.winners.length < b.value.quota && !props.pub.lottery)
const lastNum = computed(() => (b.value.pending ? null : b.value.drawn.at(-1) ?? null))

// 得主橫幅：新增得主時顯示 8 秒，聚光燈掃向中央
const banner = ref<string | null>(null)
let bannerTimer: number | undefined
watch(
  () => b.value.winners.length,
  (n, o) => {
    if (booting.value || n <= (o ?? 0)) return
    // 同時新增多位（公平抽籤確認）時全部列出
    const added = b.value.winners.slice(o ?? 0, n).map((w) => w.playerLabel)
    banner.value = `BINGO！恭喜 ${added.join('、')}`
    fx.value?.confetti(960, 1080, 140, 0.9)
    fx.value?.firework(520, 260)
    window.setTimeout(() => fx.value?.firework(1400, 240, '#ffd0d6'), 450)
    window.clearTimeout(bannerTimer)
    bannerTimer = window.setTimeout(() => (banner.value = null), 8000)
  },
)
// 揭曉瞬間：號球周圍金色光點
watch(showNum, (n, o) => {
  if (n !== null && n !== o && !booting.value && !frozen.value) window.setTimeout(() => fx.value?.sparkle(918, 520, 46, 220), flyMs.value * 0.8)
})
</script>

<template>
  <div class="scene s04">
    <Backdrop scene-key="bg.S04" variant="stage" />
    <div class="layer ui">
      <header class="head">
        <h1 class="gold shimmer">叮叮噹・好運連線</h1>
      </header>

      <div class="machine-pos"><BingoMachine :rolling="rolling" :frozen="frozen" :fast="b.fastMode" /></div>

      <div class="reveal">
        <div :class="['podium', { live: rolling || !!b.pending }]">
          <div class="rays" />
          <div class="ring" />
          <span class="ring-label en">{{ rolling ? 'DRAWING' : 'CALLED BALL' }}</span>
        </div>
        <div v-if="showNum !== null" :key="ballKey" :class="['ball-fly', { instant: booting }]" :style="{ '--fly': `${flyMs}ms` }">
          <div class="ball-spin"><Ball :n="showNum" :size="356" :tone="tone(showNum)" /></div>
        </div>
        <div v-else-if="rolling" class="rolling-text gold">搖獎中</div>
        <div v-else class="idle-text shadow-text">準備抽第 1 球</div>
      </div>

      <div class="board">
        <div class="board-head"><b>已抽號碼</b><span>{{ b.drawnCount }} / 50</span></div>
        <div class="grid">
          <span v-for="n in 50" :key="n" :class="{ hit: drawn.has(n), last: n === lastNum }">{{ n }}</span>
        </div>
      </div>

      <div class="stats">
        <div class="stat"><small>BINGO 得主</small><b>{{ b.winners.length }} / {{ b.quota }}</b></div>
        <div class="stat"><small>已抽</small><b>{{ b.drawnCount }} 球</b></div>
        <div v-if="history.length" class="hist">
          <small>前幾球</small>
          <div class="hist-balls"><Ball v-for="n in history" :key="n" :n="n" :size="78" :tone="tone(n)" /></div>
        </div>
        <div v-if="b.fastMode" class="stat fast"><b>⚡ 快速抽號</b></div>
      </div>

      <div v-if="showChecking" class="checking"><b class="gold">核對中</b><span>請持卡人唸出號碼</span></div>
      <div v-if="banner" class="win-wrap">
        <div class="spot" />
        <div class="banner win">{{ banner }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.head { position: absolute; top: 30px; left: 0; right: 0; text-align: center; }
.head h1 { margin: 0; font-size: 88px; font-weight: 900; letter-spacing: .1em; }
.machine-pos { position: absolute; left: 56px; top: 210px; transform: scale(1.1); transform-origin: 0 0; }

/* 中央揭號台 */
.reveal { position: absolute; left: 638px; top: 240px; width: 560px; height: 560px; display: grid; place-items: center; }
.podium { position: absolute; inset: 0; display: grid; place-items: center; }
.podium .ring { position: absolute; width: 468px; height: 468px; border-radius: 50%;
  background: radial-gradient(circle, rgba(10, 30, 22, .85) 58%, rgba(10, 30, 22, 0) 60%),
    conic-gradient(from 210deg, #6e5212, #fff3b8 12%, #d4af37 25%, #7a5a10 40%, #f6e27a 55%, #8a6a14 70%, #fff3b8 85%, #6e5212);
  box-shadow: 0 0 0 6px rgba(0, 0, 0, .35), 0 30px 80px rgba(0, 0, 0, .6), inset 0 0 40px rgba(0, 0, 0, .6); }
.podium .rays { position: absolute; width: 1100px; height: 1100px; border-radius: 50%; opacity: .35;
  background: repeating-conic-gradient(from 0deg, rgba(255, 236, 170, .22) 0 6deg, rgba(255, 236, 170, 0) 6deg 18deg);
  -webkit-mask-image: radial-gradient(circle, #000 25%, transparent 62%); mask-image: radial-gradient(circle, #000 25%, transparent 62%);
  animation: spin 40s linear infinite; }
.podium.live .rays { opacity: .6; animation-duration: 8s; }
@keyframes spin { to { transform: rotate(360deg); } }
.ring-label { position: absolute; bottom: 8px; font-size: 26px; letter-spacing: .3em; color: #fde68a; text-shadow: 0 2px 8px #000; }

/* 出球：從抽球機出球口沿弧線飛入、旋轉、放大落定 */
.ball-fly { position: relative; z-index: 2; animation: flyX var(--fly) cubic-bezier(.25, .7, .3, 1) both; }
.ball-spin { animation: flyY var(--fly) cubic-bezier(.3, 0, .2, 1) both, settle .5s calc(var(--fly) - 40ms) ease-out both; }
.ball-fly.instant, .ball-fly.instant .ball-spin { animation: none; }
@keyframes flyX { from { transform: translateX(-430px); } to { transform: none; } }
@keyframes flyY { 0% { transform: translateY(250px) scale(.16) rotate(-320deg); opacity: .7; } 45% { transform: translateY(-80px) scale(.6) rotate(-90deg); opacity: 1; } 100% { transform: translateY(0) scale(1) rotate(0); } }
@keyframes settle { 0% { filter: brightness(1.6); } 100% { filter: brightness(1); } }
.rolling-text { position: relative; z-index: 2; font-size: 78px; font-weight: 900; letter-spacing: .2em; animation: blink .5s ease-in-out infinite alternate; }
@keyframes blink { from { opacity: .45; } to { opacity: 1; } }
.idle-text { position: relative; z-index: 2; font-size: 48px; font-weight: 800; color: #fff8e7; }

/* 號碼板 */
.board { position: absolute; right: 44px; top: 214px; width: 660px; padding: 22px 26px 26px; border-radius: 26px;
  background: linear-gradient(180deg, rgba(8, 30, 22, .92), rgba(4, 16, 12, .94)); border: 2px solid rgba(212, 175, 55, .6);
  box-shadow: 0 30px 70px rgba(0, 0, 0, .55), inset 0 1px 0 rgba(255, 243, 184, .25); }
.board-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 14px; }
.board-head b { font-size: 36px; font-weight: 900; color: #fde68a; letter-spacing: .1em; }
.board-head span { font-size: 30px; color: #cbd5e1; font-family: var(--font-en); }
.grid { display: grid; grid-template-columns: repeat(10, 1fr); gap: 8px; }
.grid span { display: grid; place-items: center; aspect-ratio: 1; border-radius: 50%; font-size: 29px; font-weight: 800; font-family: var(--font-en); color: rgba(226, 236, 230, .62);
  background: radial-gradient(circle at 40% 35%, rgba(255, 255, 255, .1), rgba(255, 255, 255, .03)); border: 1.5px solid rgba(203, 213, 225, .22); transition: all .5s; }
.grid span.hit { color: #1d1405; background: radial-gradient(circle at 38% 32%, #fffbe0, #e8c34a 55%, #9a7414); border-color: #fff3b8; box-shadow: 0 4px 10px rgba(0, 0, 0, .45); }
.grid span.last { color: #fff; background: radial-gradient(circle at 38% 32%, #ffc2ca, #d0283f 55%, #6b0f1d); box-shadow: 0 0 0 3px #fff3b8, 0 0 26px rgba(255, 120, 140, .8); animation: pulse 1.4s ease-in-out infinite; }
@keyframes pulse { 50% { transform: scale(1.12); } }

/* 底部短統計 */
.stats { position: absolute; left: 60px; right: 60px; bottom: 34px; display: flex; gap: 18px; align-items: center; }
.stat, .hist { display: flex; align-items: center; gap: 14px; padding: 10px 24px; border-radius: 16px; background: rgba(0, 0, 0, .5); border: 1px solid rgba(212, 175, 55, .45); }
.stat small, .hist small { font-size: 26px; color: #cbd5e1; font-weight: 700; }
.stat b { font-size: 40px; color: #fde68a; font-weight: 900; font-family: var(--font-en); }
.stat.fast b { font-family: var(--font-zh); font-size: 30px; }
.hist-balls { display: flex; gap: 10px; }
.checking { position: absolute; right: 44px; top: 836px; width: 660px; padding: 14px; border-radius: 18px; display: flex; gap: 24px; align-items: baseline; justify-content: center;
  background: rgba(107, 29, 44, .85); border: 2px solid #f6e27a; animation: blink 1s ease-in-out infinite alternate; }
.checking b { font-size: 50px; }
.checking span { font-size: 34px; color: #fff8e7; }
.win-wrap { position: absolute; inset: 0; z-index: 5; pointer-events: none; }
.spot { position: absolute; left: 50%; top: -200px; width: 900px; height: 1400px; margin-left: -450px; transform-origin: 50% 0; mix-blend-mode: screen;
  background: linear-gradient(180deg, rgba(255, 240, 190, .55), rgba(255, 240, 190, 0) 80%); clip-path: polygon(42% 0, 58% 0, 100% 100%, 0 100%); filter: blur(8px); animation: sweep 1.6s ease-out both; }
@keyframes sweep { from { transform: rotate(-35deg); opacity: 0; } to { transform: rotate(0); opacity: 1; } }
.win { bottom: 190px; animation: bannerIn .6s cubic-bezier(.2, 1.5, .4, 1) both; }
@keyframes bannerIn { from { transform: translateX(-50%) scale(.3); opacity: 0; } to { transform: translateX(-50%) scale(1); opacity: 1; } }
</style>
