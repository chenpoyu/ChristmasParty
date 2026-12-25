<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { gsap } from 'gsap'
import type { PublicState } from '@/core/publicView'
import { openingProgress } from '@/core/state'
import { assetFullUrl } from '@/assets-registry'
import ProceduralStage from '@/shared/ProceduralStage.vue'
import Sleigh from '@/shared/Sleigh.vue'
import { usePresenter } from '../ctx'
import { EVENT_DATA } from '@/core/runtime'

/**
 * S02 電影級開場（D11，Gate 2）：以正式 S01 主視覺（原尺寸 2688×1512）為底片，做虛擬鏡頭運鏡。
 * 六幕：0–3 甦醒｜3–7 雪橇｜7–11.5 點燈｜11.5–15 禮物｜15–18.5 主題高潮｜18.5–20 定格
 * - 時間軸以權威狀態（startedAt / offsetMs）定位；重整、晚開、暫停、跳過、重播都對齊同一時間點。
 * - seek 時不觸發一次性粒子（suppressEvents），只有正常播放才會觸發。
 * - 素材缺漏時退回程式繪製夜空，流程與時間軸不變。
 */
const props = defineProps<{ pub: PublicState }>()
const { fx, now, frozen } = usePresenter()
const root = ref<HTMLDivElement | null>(null)
const plateUrl = assetFullUrl('bg.S01')
const plateOk = ref(!!plateUrl)

// 虛擬鏡頭（底片座標，1920×1080 基準）
const cam = reactive({ cx: 1050, cy: 330, s: 1.9 })
const look = reactive({ bright: 0.0, sat: 0.6, lit: 0, glow: 0 })
const sleighPos = reactive({ x: -480, y: 240, r: -8 })
let tl: gsap.core.Timeline | null = null
let syncTimer: number | undefined

function clampCam() {
  const hw = 960 / cam.s
  const hh = 540 / cam.s
  return { cx: Math.min(Math.max(cam.cx, hw), 1920 - hw), cy: Math.min(Math.max(cam.cy, hh), 1080 - hh), s: cam.s }
}
/** 底片座標 → 螢幕座標（給粒子定位） */
function toScreen(x: number, y: number) {
  const c = clampCam()
  return { x: (x - c.cx) * c.s + 960, y: (y - c.cy) * c.s + 540 }
}
function plateStyle() {
  const c = clampCam()
  return {
    transform: `translate(${960 - c.cx * c.s}px, ${540 - c.cy * c.s}px) scale(${c.s})`,
    filter: `brightness(${look.bright}) saturate(${look.sat})`,
  }
}
function q(sel: string) {
  return root.value!.querySelector(sel)
}
function spark(x: number, y: number, n: number, r: number, color?: string) {
  if (frozen.value) return
  const p = toScreen(x, y)
  fx.value?.sparkle(p.x, p.y, n, r * clampCam().s, color)
}

const GIFTS = [
  { x: 1150, y: 930 },
  { x: 1420, y: 985 },
  { x: 1760, y: 935 },
]

function build() {
  const t = gsap.timeline({ paused: true })
  const E = 'power2.inOut'

  // ── 第一幕 0–3s：黑暗中甦醒，星空與極光浮現，鏡頭緩推
  t.addLabel('wake', 0)
  t.fromTo(look, { bright: 0 }, { bright: 0.42, duration: 2.8, ease: 'power1.inOut' }, 0)
  t.fromTo(cam, { cx: 1000, cy: 360, s: 2.05 }, { cx: 1080, cy: 320, s: 1.85, duration: 3.2, ease: 'none' }, 0)
  t.fromTo(q('.aurora-veil'), { opacity: 0 }, { opacity: 0.9, duration: 2.6, ease: 'power1.out' }, 0.2)
  t.fromTo(q('.title-card'), { opacity: 0, letterSpacing: '0.6em' }, { opacity: 1, letterSpacing: '0.42em', duration: 1.4 }, 0.6)
  t.to(q('.title-card'), { opacity: 0, duration: 0.8 }, 2.4)
  t.call(() => fx.value?.setStars(true, 200), [], 0.05)
  t.call(() => spark(1150, 300, 26, 160, '#c7fff0'), [], 1.4)

  // ── 第二幕 3–7s：雪橇與馴鹿自左下劃向右上，金色尾跡；鏡頭跟搖
  t.addLabel('sleigh', 3)
  t.to(cam, { cx: 1260, cy: 300, s: 1.7, duration: 4, ease: 'sine.inOut' }, 3)
  t.fromTo(sleighPos, { x: -480, y: 300, r: -10 }, {
    x: 2050, y: 60, r: -4, duration: 4, ease: 'power1.inOut',
    onUpdate: () => {
      if (!frozen.value) fx.value?.trail(sleighPos.x + 70, sleighPos.y + 150, 5)
    },
  }, 3)
  t.fromTo(q('.sleigh-wrap'), { opacity: 0 }, { opacity: 1, duration: 0.3 }, 3)
  t.to(q('.sleigh-wrap'), { opacity: 0, duration: 0.3 }, 6.75)

  // ── 第三幕 7–11.5s：鏡頭推向聖誕樹，燈光由下而上點亮、頂光打下
  t.addLabel('tree', 7)
  t.to(q('.aurora-veil'), { opacity: 0.35, duration: 2 }, 7)
  t.call(() => fx.value?.setStars(false), [], 7.6)
  t.to(cam, { cx: 1480, cy: 520, s: 1.42, duration: 2.6, ease: E }, 7)
  t.to(look, { bright: 0.62, sat: 0.85, duration: 1.2 }, 7.4)
  t.fromTo(look, { lit: 0 }, { lit: 1, duration: 2.4, ease: 'sine.inOut' }, 7.8)
  t.to(look, { bright: 1.0, sat: 1.05, glow: 1, duration: 1.6, ease: 'power2.out' }, 9.2)
  ;[8.3, 8.9, 9.5, 10.1, 10.6].forEach((at, i) => t.call(() => spark(1480, 880 - i * 170, 22, 120 - i * 12), [], at))
  t.call(() => spark(1480, 90, 60, 70, '#fff3c4'), [], 10.8)

  // ── 第四幕 11.5–15s：鏡頭下搖到禮物，三聲鼓點各自亮起光柱
  t.addLabel('gifts', 11.5)
  t.to(cam, { cx: 1460, cy: 860, s: 1.75, duration: 1.6, ease: E }, 11.4)
  GIFTS.forEach((g, i) => {
    const at = 12.1 + i * 0.75
    t.fromTo(q(`.beam-${i}`), { opacity: 0, scaleY: 0.2 }, { opacity: 1, scaleY: 1, duration: 0.45, ease: 'power3.out' }, at)
    t.call(() => spark(g.x, g.y - 40, 34, 90), [], at)
  })
  t.to(cam, { cx: 1400, cy: 760, s: 1.55, duration: 1.4, ease: 'sine.inOut' }, 13.6)

  // ── 第五幕 15–18.5s：拉遠全景，遮幅收起，閃光與燙金主題，煙火彩帶高潮
  t.addLabel('title', 15)
  t.to(cam, { cx: 960, cy: 540, s: 1.0, duration: 2.2, ease: 'power3.inOut' }, 14.9)
  t.to(q('.bars'), { '--bar': '0px', duration: 1.2, ease: E } as gsap.TweenVars, 15)
  t.fromTo(q('.flash'), { opacity: 0 }, { opacity: 0.85, duration: 0.12, yoyo: true, repeat: 1, ease: 'power1.out' }, 15)
  t.to(GIFTS.map((_, i) => q(`.beam-${i}`)), { opacity: 0.25, duration: 1.0 }, 15.0)
  t.fromTo(q('.headline .kicker'), { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.8 }, 15.5)
  t.fromTo(q('.headline h1'), { opacity: 0, scale: 0.86, filter: 'blur(16px)' }, { opacity: 1, scale: 1, filter: 'blur(0px)', duration: 1.3, ease: 'power3.out' }, 15.7)
  t.fromTo(q('.headline h1'), { backgroundPosition: '100% 0%' }, { backgroundPosition: '0% 0%', duration: 1.6, ease: 'power2.inOut' }, 16.4)
  t.call(() => {
    fx.value?.firework(380, 260, '#f6e27a', 110)
    fx.value?.firework(1060, 200, '#ffe1e6', 100)
  }, [], 15.9)
  t.call(() => fx.value?.confetti(560, 1080, 150, 0.8), [], 16.3)
  t.call(() => fx.value?.firework(720, 150, '#fff3b8', 130), [], 16.9)
  t.call(() => fx.value?.firework(240, 180, '#c7fff0', 90), [], 17.5)

  // ── 第六幕 18.5–20s：副標、日期與主辦單位，動態收斂並開始飄雪
  t.addLabel('hold', 18.5)
  t.fromTo(q('.headline .sub'), { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.9 }, 17.6)
  t.fromTo(q('.headline .meta'), { opacity: 0 }, { opacity: 1, duration: 0.9 }, 18.4)
  t.to(GIFTS.map((_, i) => q(`.beam-${i}`)), { opacity: 0, duration: 1.2 }, 18.6)
  t.to(q('.aurora-veil'), { opacity: 0, duration: 1.2 }, 18.6)
  t.call(() => fx.value?.setSnow(10), [], 18.6)
  t.set({}, {}, 20)
  return t
}

function sync() {
  if (!tl) return
  const o = props.pub.opening
  const target = openingProgress(o, now.value) / 1000
  if (o.status === 'playing' && !props.pub.emergency && target < 20) {
    if (Math.abs(tl.time() - target) > 0.35) tl.seek(target, true)
    if (tl.paused()) tl.play()
  } else {
    tl.pause()
    tl.seek(o.status === 'ready' ? 0 : target, true)
  }
}

let tick = 0
const plateCss = ref(plateStyle())
function frame() {
  plateCss.value = plateStyle()
  tick = requestAnimationFrame(frame)
}

onMounted(() => {
  tl = build()
  sync()
  syncTimer = window.setInterval(sync, 1000)
  tick = requestAnimationFrame(frame)
})
onBeforeUnmount(() => {
  window.clearInterval(syncTimer)
  cancelAnimationFrame(tick)
  tl?.kill()
  fx.value?.clear()
})
watch(
  () => [props.pub.opening.status, props.pub.opening.playId, props.pub.opening.startedAt, props.pub.opening.offsetMs, props.pub.emergency],
  (n, o) => {
    if (o && n[1] !== o[1]) fx.value?.clear()
    sync()
  },
)
</script>

<template>
  <div ref="root" class="scene s02">
    <!-- 底片層：隨鏡頭移動 -->
    <div class="plate" :style="plateCss">
      <img v-if="plateOk" :src="plateUrl!" alt="" draggable="false" @error="plateOk = false" />
      <ProceduralStage v-else variant="night" />
      <div class="tree-lights" :style="{ '--lit': look.lit, opacity: look.glow * 0.9 + look.lit * 0.3 }" />
      <div class="unlit" :style="{ '--lit': `${look.lit * 115 - 15}%` }" />
      <div v-for="(g, i) in GIFTS" :key="i" :class="['gift-beam', `beam-${i}`]" :style="{ left: `${g.x}px`, top: `${g.y}px` }" />
    </div>
    <!-- 螢幕層 -->
    <div class="aurora-veil" />
    <div class="sleigh-wrap" :style="{ transform: `translate(${sleighPos.x}px, ${sleighPos.y}px) rotate(${sleighPos.r}deg)` }"><Sleigh /></div>
    <div class="vignette" />
    <div class="title-card en">A JOYFUL CHRISTMAS</div>
    <div class="headline">
      <div class="kicker en gold">2026 CHRISTMAS PARTY</div>
      <h1 class="gold">{{ EVENT_DATA.config.title }}</h1>
      <p class="sub shadow-text">{{ EVENT_DATA.config.tagline }}</p>
      <p class="meta shadow-text">2026.12.24　｜　{{ EVENT_DATA.config.organizer }}</p>
    </div>
    <div class="bars" style="--bar: 86px"><i /><i /></div>
    <div class="flash" />
  </div>
</template>

<style scoped>
.s02 { position: absolute; inset: 0; overflow: hidden; background: #000; }
.plate { position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; transform-origin: 0 0; will-change: transform, filter; }
.plate img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
/* 點燈前：樹區暗幕，由下往上被燈光取代 */
.unlit { position: absolute; left: 1150px; top: 0; width: 680px; height: 1000px; background: rgba(4, 8, 22, 0.62);
  -webkit-mask-image: linear-gradient(to top, transparent var(--lit), #000 calc(var(--lit) + 14%)), radial-gradient(ellipse 50% 50% at 50% 50%, #000 62%, transparent 100%);
  mask-image: linear-gradient(to top, transparent var(--lit), #000 calc(var(--lit) + 14%)), radial-gradient(ellipse 50% 50% at 50% 50%, #000 62%, transparent 100%);
  -webkit-mask-composite: source-in; mask-composite: intersect; pointer-events: none; }
.tree-lights { position: absolute; left: 1180px; top: 40px; width: 600px; height: 920px; mix-blend-mode: screen; pointer-events: none;
  background: radial-gradient(ellipse 45% 55% at 50% 55%, rgba(255, 214, 120, 0.42), rgba(255, 214, 120, 0) 70%); }
.gift-beam { position: absolute; width: 300px; height: 820px; margin-left: -150px; margin-top: -800px; transform-origin: 50% 100%; opacity: 0; mix-blend-mode: screen; pointer-events: none;
  background:
    radial-gradient(ellipse 22% 7% at 50% 98%, rgba(255, 246, 210, 0.95), rgba(255, 246, 210, 0) 100%),
    linear-gradient(0deg, rgba(255, 230, 160, 0.55), rgba(255, 226, 140, 0.16) 40%, rgba(255, 226, 140, 0) 90%);
  -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 42%, #000 58%, transparent 100%);
  mask-image: linear-gradient(90deg, transparent 0%, #000 42%, #000 58%, transparent 100%);
  clip-path: polygon(40% 100%, 60% 100%, 100% 0, 0 0); filter: blur(10px); }
.aurora-veil { position: absolute; inset: 0; opacity: 0; mix-blend-mode: screen; pointer-events: none;
  background:
    radial-gradient(ellipse 40% 22% at 42% 30%, rgba(46, 230, 166, 0.30), rgba(0, 0, 0, 0) 70%),
    radial-gradient(ellipse 30% 18% at 70% 18%, rgba(87, 184, 255, 0.22), rgba(0, 0, 0, 0) 70%);
  animation: veil 9s ease-in-out infinite alternate; }
@keyframes veil { from { transform: translateX(-40px) skewX(-6deg); } to { transform: translateX(40px) skewX(6deg); } }
.sleigh-wrap { position: absolute; left: 0; top: 0; width: 520px; height: 150px; opacity: 0; filter: drop-shadow(0 0 18px rgba(255, 226, 140, 0.55)); }
.vignette { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(ellipse at 50% 50%, rgba(0, 0, 0, 0) 52%, rgba(0, 0, 0, 0.7) 100%); }
.title-card { position: absolute; left: 0; right: 0; top: 500px; text-align: center; font-size: 34px; color: rgba(255, 243, 200, 0.85); letter-spacing: 0.42em; opacity: 0; }
.headline { position: absolute; left: 40px; width: 1180px; top: 0; bottom: 0; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; }
.headline .kicker { font-size: 36px; opacity: 0; }
.headline h1 { position: relative; margin: 6px 0; font-size: 116px; font-weight: 900; letter-spacing: 0.06em; line-height: 1.15; opacity: 0; }
.headline .sub { margin: 0; font-size: 52px; font-weight: 700; letter-spacing: 0.12em; color: #fff8e7; opacity: 0; }
.headline .meta { margin: 16px 0 0; font-size: 38px; font-weight: 700; color: #fde68a; letter-spacing: 0.08em; opacity: 0; }
.bars i { position: absolute; left: 0; right: 0; height: var(--bar); background: #000; z-index: 55; }
.bars i:first-child { top: 0; }
.bars i:last-child { bottom: 0; }
.flash { position: absolute; inset: 0; background: radial-gradient(ellipse at 40% 45%, #fff8e7, rgba(255, 248, 231, 0.2) 70%); opacity: 0; pointer-events: none; z-index: 56; }
</style>
