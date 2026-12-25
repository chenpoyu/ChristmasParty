<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { PublicState } from '@/core/publicView'
import Backdrop from '@/shared/Backdrop.vue'
import GiftBox from '@/shared/GiftBox.vue'
import { usePresenter } from '../ctx'

/**
 * S08 福袋大揭曉。千元得主姓名與金額只在 Host 確認實物並按「播放慶祝」後才出現在公開快照（D4）。
 * 倒數以 phaseAt 計算，晚開投影也會同步。
 */
const props = defineProps<{ pub: PublicState }>()
const { fx, now, booting, frozen } = usePresenter()
const f = computed(() => props.pub.finale)
const ph = computed(() => f.value.phase)
const countdown = computed(() => {
  if (ph.value !== 'greenCountdown' && ph.value !== 'redCountdown') return null
  const s = 3 - Math.floor((now.value - f.value.phaseAt) / 1000)
  return s > 0 ? String(s) : '打開！'
})
const greenOpen = computed(() => ['greenOpen', 'redCountdown', 'redOpen', 'grandWait', 'grandCelebration', 'done'].includes(ph.value))
const redOpen = computed(() => ['redOpen', 'grandWait', 'grandCelebration', 'done'].includes(ph.value))
const focus = computed(() => (['greenCountdown', 'greenOpen'].includes(ph.value) ? 'green' : ['redCountdown', 'redOpen'].includes(ph.value) ? 'red' : 'both'))
let celebrate: number | undefined
const timers: number[] = []
const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(() => !frozen.value && fn(), ms))
function burst(i: number) {
  fx.value?.confetti(960, 1080, 160, 0.9)
  fx.value?.firework(380 + (i % 3) * 120, 260, '#f6e27a', 110)
  later(350, () => fx.value?.firework(1540 - (i % 2) * 140, 240, '#ffd0d6', 100))
  later(750, () => fx.value?.firework(960, 170, '#fff3b8', 130))
}
// 盒子中心（gap 260、禮盒寬 size×1.12）
const BOX_X = { green: 662, red: 1258 }
watch(ph, (p, o) => {
  if (booting.value || p === o) return
  const side = p === 'greenOpen' ? 'green' : p === 'redOpen' ? 'red' : null
  if (side) {
    const x = side === 'green' ? (focus.value === 'green' ? BOX_X.green - 30 : BOX_X.green) : BOX_X.red + 30
    later(450, () => fx.value?.sparkle(x, 470, 60, 220))
    later(650, () => fx.value?.confetti(x, 1080, 120, 0.8))
    later(900, () => fx.value?.firework(x, 200, side === 'green' ? '#b9f5d2' : '#ffd0d6', 90))
  }
})
// 千元大獎：金額跳表 0 → 金額（1.6s），金幣雨＋分段煙火（共 6 波，10 秒內收斂）
const grandStart = ref(0)
const shownAmount = computed(() => {
  const g = f.value.grand
  if (!g) return 0
  const k = Math.min(1, Math.max(0, (now.value - grandStart.value - 600) / 1600))
  return Math.round(g.amountTwd * (1 - Math.pow(1 - k, 3)))
})
watch(
  () => f.value.grand?.playId,
  (id, o) => {
    window.clearInterval(celebrate)
    if (!id) return
    grandStart.value = booting.value || id === o ? 0 : now.value
    if (id === o || booting.value) return
    later(2200, () => fx.value?.coinRain(70))
    burst(0)
    let n = 0
    celebrate = window.setInterval(() => {
      if (++n > 5 || frozen.value) return window.clearInterval(celebrate)
      burst(n)
      if (n === 3) fx.value?.coinRain(40)
    }, 1800)
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  window.clearInterval(celebrate)
  timers.forEach((x) => window.clearTimeout(x))
  fx.value?.clear()
})
</script>

<template>
  <div :class="['scene', 's08', `ph-${ph}`]">
    <Backdrop scene-key="bg.S08" variant="theater" scrim="center" :dim="ph === 'grandWait' ? 0.45 : 0" />
    <div class="layer ui">
      <header v-if="ph !== 'grandCelebration'" class="scene-head"><h1 class="gold shimmer">聖誕福袋大揭曉</h1></header>

      <div v-if="!countdown && ph !== 'grandCelebration' && ph !== 'grandWait'" :class="['boxes', focus]">
        <div class="box green"><GiftBox tone="green" :size="300" :open="greenOpen" :instant="booting || (greenOpen && ph !== 'greenOpen')" /><p class="shadow-text">綠色福袋</p></div>
        <div class="box red"><GiftBox tone="red" :size="300" :open="redOpen" :instant="booting || (redOpen && ph !== 'redOpen')" /><p class="shadow-text">紅色福袋</p></div>
      </div>

      <div v-if="countdown" class="count-wrap">
        <p class="count-label shadow-text">{{ ph === 'greenCountdown' ? '綠色福袋' : '紅色福袋' }}</p>
        <div class="count-stage">
          <i :key="'r' + countdown" :class="['pulse-ring', ph === 'greenCountdown' ? 'g' : 'r']" />
          <div :key="countdown" :class="['count', 'gold', ph === 'greenCountdown' ? 'g' : 'r', { go: countdown.length > 1 }]">{{ countdown }}</div>
        </div>
      </div>
      <p v-if="ph === 'intro'" class="caption shadow-text">準備好手上的福袋，我們一起倒數！</p>
      <p v-if="ph === 'greenOpen'" class="caption shadow-text">打開綠色福袋，看看聖誕老人送了什麼！</p>
      <p v-if="ph === 'redOpen'" class="caption shadow-text">紅色福袋得主，打開你的驚喜！</p>

      <div v-if="ph === 'grandWait'" class="wait">
        <i class="sweep s1" /><i class="sweep s2" />
        <p class="gold q">今天的千元大獎……</p>
        <p class="shadow-text">在誰的紅色福袋裡？</p>
      </div>

      <div v-if="ph === 'grandCelebration' && f.grand" :key="f.grand.playId" class="grand">
        <div class="rays" />
        <div class="rays r2" />
        <p class="en gold kicker">GRAND PRIZE</p>
        <div class="amount gold shimmer">NT$ {{ shownAmount.toLocaleString('en-US') }}</div>
        <div class="name">恭喜 <span class="gold">{{ f.grand.displayName }}</span></div>
        <p class="shadow-text thanks">也恭喜所有今天拿到聖誕好禮的夥伴！</p>
      </div>
      <div v-else-if="ph === 'grandCelebration' || ph === 'done'" class="wait">
        <p class="gold q">恭喜所有得獎夥伴！</p>
        <p class="shadow-text">MERRY CHRISTMAS</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.boxes { position: absolute; left: 0; right: 0; top: 370px; display: flex; justify-content: center; gap: 260px; }
.box { text-align: center; transition: transform .8s, opacity .8s; }
.box p { font-size: 46px; font-weight: 900; margin: 18px 0 0; color: #fff8e7; }
.boxes.green .red, .boxes.red .green { opacity: .55; transform: scale(.85); }
.boxes.green .green, .boxes.red .red { transform: scale(1.12); }
.count-wrap { position: absolute; left: 0; right: 0; top: 190px; text-align: center; }
.count-label { font-size: 60px; font-weight: 900; color: #fff8e7; margin: 0; }
.count-stage { position: relative; display: grid; place-items: center; height: 460px; }
.pulse-ring { position: absolute; width: 380px; height: 380px; border-radius: 50%; border: 10px solid; animation: ring 1s ease-out both; }
.pulse-ring.g { border-color: rgba(134, 239, 172, .7); }
.pulse-ring.r { border-color: rgba(252, 165, 165, .7); }
@keyframes ring { from { transform: scale(.6); opacity: 1; } to { transform: scale(1.9); opacity: 0; } }
.count.go { font-size: 260px; font-family: var(--font-zh); }
.count { position: relative; font-size: 420px; font-weight: 900; font-family: var(--font-en); line-height: 1.05; animation: countIn .9s cubic-bezier(.2, 1.4, .4, 1) both; }
.count.g { filter: drop-shadow(0 0 60px rgba(80, 220, 140, .55)); }
.count.r { filter: drop-shadow(0 0 60px rgba(255, 90, 110, .55)); }
@keyframes countIn { from { transform: scale(2.4); opacity: 0; } to { transform: scale(1); opacity: 1; } }
.caption { position: absolute; left: 0; right: 0; bottom: 70px; text-align: center; font-size: 54px; font-weight: 900; color: #fff8e7; margin: 0; }
.wait { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; }
.sweep { position: absolute; top: -100px; width: 520px; height: 1400px; margin-left: -260px; transform-origin: 50% 0; mix-blend-mode: screen; pointer-events: none;
  background: linear-gradient(180deg, rgba(255, 240, 190, .4), rgba(255, 240, 190, 0) 85%); clip-path: polygon(44% 0, 56% 0, 100% 100%, 0 100%); filter: blur(6px); }
.sweep.s1 { left: 30%; animation: sw 3.2s ease-in-out infinite alternate; }
.sweep.s2 { left: 70%; animation: sw 3.2s ease-in-out infinite alternate-reverse; }
@keyframes sw { from { transform: rotate(-28deg); } to { transform: rotate(28deg); } }
.wait .q { font-size: 120px; font-weight: 900; margin: 0; animation: pulse 1.4s ease-in-out infinite alternate; }
.wait p { font-size: 60px; color: #fff8e7; font-weight: 800; }
@keyframes pulse { from { transform: scale(.97); } to { transform: scale(1.03); } }
.grand { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; animation: grandIn 1.2s cubic-bezier(.2, 1.3, .4, 1) both; }
@keyframes grandIn { from { transform: scale(.4); opacity: 0; filter: blur(16px); } to { transform: none; opacity: 1; filter: none; } }
.rays { position: absolute; left: 50%; top: 50%; width: 2400px; height: 2400px; margin: -1200px; background: repeating-conic-gradient(from 0deg, rgba(255, 236, 170, .16) 0 8deg, rgba(255, 236, 170, 0) 8deg 20deg); animation: spin 30s linear infinite; mask-image: radial-gradient(circle, #000 10%, transparent 55%); z-index: -1; }
@keyframes spin { to { transform: rotate(360deg); } }
.rays.r2 { width: 1800px; height: 1800px; margin: -900px; background: repeating-conic-gradient(from 5deg, rgba(255, 210, 120, .14) 0 3deg, rgba(255, 210, 120, 0) 3deg 12deg); animation-direction: reverse; animation-duration: 45s; }
.name { animation: nameIn .9s 2.1s cubic-bezier(.2, 1.4, .4, 1) both; }
.thanks { animation: nameIn .9s 3s ease-out both; }
@keyframes nameIn { from { opacity: 0; transform: translateY(40px) scale(.8); } to { opacity: 1; transform: none; } }
.kicker { font-size: 56px; margin: 0; }
.amount { font-size: 260px; font-weight: 900; font-family: var(--font-en); line-height: 1.05; letter-spacing: .02em; }
.name { font-size: 110px; font-weight: 900; color: #fff8e7; text-shadow: 0 6px 24px rgba(0, 0, 0, .7); }
.thanks { font-size: 46px; color: #fff8e7; font-weight: 700; margin: 20px 0 0; }
</style>
