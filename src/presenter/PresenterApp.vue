<script setup lang="ts">
import './presenter.css'
import { computed, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue'
import { gsap } from 'gsap'
import type { Route } from '@/route'
import type { PublicState } from '@/core/publicView'
import { PresenterClient } from '@/sync/presenterClient'
import { FxEngine } from '@/fx/FxEngine'
import { AudioEngine } from '@/audio/AudioEngine'
import { timerRemaining, openingProgress } from '@/core/state'
import { CTX } from './ctx'
import CountdownRing from '@/shared/CountdownRing.vue'
import LotteryOverlay from './LotteryOverlay.vue'
import S01 from './scenes/S01Standby.vue'
import S02 from './scenes/S02Opening.vue'
import S03 from './scenes/S03Dining.vue'
import S04 from './scenes/S04Bingo.vue'
import S05 from './scenes/S05Zhuyin.vue'
import S06 from './scenes/S06Quiz.vue'
import S07 from './scenes/S07Mystery.vue'
import S08 from './scenes/S08Finale.vue'
import S09 from './scenes/S09Closing.vue'

const props = defineProps<{ route: Route }>()
const SCENES = { S01, S02, S03, S04, S05, S06, S07, S08, S09 }
const isPreview = props.route.preview
const isSingle = props.route.single
const client = new PresenterClient(props.route.mode, isPreview ? 'preview' : 'presenter')
const pub = shallowRef<PublicState | null>(null)
const now = ref(Date.now())
const booting = ref(true)
const frozen = ref(false)
const fx = shallowRef<FxEngine | null>(null)
const audio = isPreview ? null : new AudioEngine()
const audioState = ref(audio ? audio.status : 'preview')
const fxCanvas = ref<HTMLCanvasElement | null>(null)
const curtain = ref<HTMLDivElement | null>(null)
const scale = ref(1)
provide(CTX, { fx, audio, now, booting, frozen })

client.audioStatus = () => (audio ? audio.status : 'preview')

function fit() {
  scale.value = Math.min(window.innerWidth / 1920, window.innerHeight / 1080)
}
let raf = 0
function tick() {
  now.value = Date.now()
  raf = requestAnimationFrame(tick)
}
let statusTimer: number | undefined

async function unlockAudio() {
  if (!audio) return
  await audio.unlock()
  audioState.value = audio.status
  client.sendStatus()
  syncBgm()
}

/** 單螢幕模式：按鍵轉給 Host（父視窗） */
function onKey(e: KeyboardEvent) {
  unlockAudio()
  if (isSingle && window.parent !== window) {
    if (e.code === 'Space' || e.key.startsWith('Arrow')) e.preventDefault()
    window.parent.postMessage({ t: 'xmas26-key', key: e.key, code: e.code, repeat: e.repeat }, location.origin)
  }
}

onMounted(() => {
  fit()
  window.addEventListener('resize', fit)
  window.addEventListener('keydown', onKey)
  window.addEventListener('pointerdown', unlockAudio)
  if (fxCanvas.value) fx.value = new FxEngine(fxCanvas.value)
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__kwFx = fx.value
  // 唯讀診斷（長時間運行測試與現場排錯用；不提供任何寫入能力）
  ;(window as unknown as Record<string, unknown>).__xmas26diag = () => ({
    scene: pub.value?.scene ?? null,
    frozen: frozen.value,
    particles: fx.value?.total ?? 0,
    audioNodes: audio?.activeNodes ?? 0,
    audioState: audio?.status ?? 'unsupported',
    domNodes: document.getElementsByTagName('*').length,
  })
  client.onChange(() => onPub(client.pub))
  client.start()
  if (!client.pub) booting.value = false
  raf = requestAnimationFrame(tick)
  statusTimer = window.setInterval(() => {
    if (audio) audioState.value = audio.status
  }, 1000)
  unlockAudio()
})
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.clearInterval(statusTimer)
  window.removeEventListener('resize', fit)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('pointerdown', unlockAudio)
  client.stop()
  fx.value?.destroy()
  audio?.hardStop()
})

// ---------- 狀態變化 → 一次性音效／轉場 ----------
let prev: PublicState | null = null
function onPub(p: PublicState | null) {
  if (!p) return
  const old = prev
  pub.value = p
  prev = p
  if (!old || old.sessionId !== p.sessionId) {
    // 首次載入或重設：只建立基準，不重播任何音效或一次性動畫
    booting.value = true
    requestAnimationFrame(() => requestAnimationFrame(() => (booting.value = false)))
    applyFreeze(p.emergency)
    applyAudioSettings(p)
    syncBgm()
    return
  }
  applyAudioSettings(p)
  if (p.emergency !== old.emergency) applyFreeze(p.emergency)
  if (p.emergency) return
  if (p.transitionId !== old.transitionId) {
    curtainSweep()
    cue('transition')
  }
  if (p.audio.testSeq !== old.audio.testSeq) cue('test')
  const pd = p.bingo.pending
  if (pd && pd.drawId !== old.bingo.pending?.drawId && Date.now() - pd.createdAt < pd.rollMs) cue('bingo-roll')
  if (p.bingo.lastDrawId && p.bingo.lastDrawId !== old.bingo.lastDrawId && p.bingo.drawnCount > old.bingo.drawnCount) cue('bingo-reveal')
  if (p.bingo.winners.length > old.bingo.winners.length) cue('winner')
  if (p.lottery && p.lottery.lotteryId !== old.lottery?.lotteryId) cue('lottery')
  for (const g of ['zhuyin', 'quiz'] as const) {
    const a = p.qa[g]
    const b = old.qa[g]
    if (!a) continue
    if (a.judgeSeq !== (b?.id === a.id ? b.judgeSeq : 0) && a.judged) cue(a.judged === 'correct' ? 'right' : 'wrong')
    if (a.phase === 'revealed' && (b?.id !== a.id || b.phase !== 'revealed')) cue(g === 'zhuyin' ? 'decode' : 'right')
    if (a.winnerLabel && a.winnerLabel !== (b?.id === a.id ? b.winnerLabel : null)) cue('winner')
    const bd = p.board?.[g]
    const ob = old.board?.[g]
    if (bd && bd.seq !== ob?.seq) cue('transition')
    if (bd?.settled && !ob?.settled) cue('winner')
  }
  if (p.scene === 'S07' && p.mystery.phase !== old.mystery.phase) {
    if (p.mystery.phase === 'suspense') cue('mystery')
    if (p.mystery.phase === 'santa') cue('santa')
    if (p.mystery.phase === 'reveal') cue('gift-open')
  }
  if (p.scene === 'S08' && p.finale.phase !== old.finale.phase) {
    if (p.finale.phase === 'greenOpen' || p.finale.phase === 'redOpen') cue('gift-open')
  }
  if (p.finale.grand && p.finale.grand.playId !== old.finale.grand?.playId) cue('grand-prize')
  // 開場配樂
  const o = p.opening
  if (p.scene === 'S02' && o.status === 'playing' && (old.opening.status !== 'playing' || o.playId !== old.opening.playId || old.scene !== 'S02')) {
    audio?.hardStop()
    audio?.playOpening(openingProgress(o, Date.now()) / 1000)
  }
  // 福袋 3-2-1：依 phaseAt 對齊排程三聲倒數；千元揭曉前：鼓聲滾奏
  if (p.scene === 'S08' && p.finale.phase !== old.finale.phase) {
    if (p.finale.phase === 'greenCountdown' || p.finale.phase === 'redCountdown') audio?.countdown3((Date.now() - p.finale.phaseAt) / 1000)
    if (p.finale.phase === 'grandWait') cue('drumroll')
  }
  if (o.status === 'paused' && old.opening.status === 'playing') audio?.hardStop()
  if (p.scene !== old.scene || p.audio.bgm !== old.audio.bgm || p.audio.muted !== old.audio.muted) syncBgm()
}

function cue(c: Parameters<AudioEngine['play']>[0]) {
  if (!audio || booting.value) return
  audio.play(c)
}
function applyAudioSettings(p: PublicState) {
  audio?.setVolume(p.audio.master, p.audio.muted)
}
function syncBgm() {
  const p = pub.value
  if (!audio || !p) return
  if (p.emergency) return audio.stopBgm()
  if (p.scene === 'S03') audio.startBgm('dining', p.audio.bgm)
  else if (p.scene === 'S09') audio.startBgm('closing', p.audio.bgm)
  else audio.stopBgm()
}
function applyFreeze(on: boolean) {
  frozen.value = on
  fx.value?.freeze(on)
  if (on) {
    gsap.globalTimeline.pause()
    audio?.hardStop()
  } else {
    gsap.globalTimeline.resume()
    syncBgm()
  }
}
function curtainSweep() {
  if (!curtain.value) return
  gsap.fromTo(curtain.value, { opacity: 0 }, { opacity: 0.9, duration: 0.25, yoyo: true, repeat: 1, ease: 'power2.inOut' })
}

// ---------- 倒數音效（最後 5 秒） ----------
let lastTickSec = -1
watch(now, (t) => {
  const p = pub.value
  if (!p || p.emergency || p.timer.status !== 'running') return
  const sec = Math.ceil(timerRemaining(p.timer, t) / 1000)
  if (sec !== lastTickSec) {
    if (sec > 0 && sec <= 5 && lastTickSec !== -1) cue('tick')
    lastTickSec = sec
  }
})

const stageStyle = computed(() => ({ transform: `scale(${scale.value}) translate(-50%, -50%)`, transformOrigin: '0 0' }))
const showTimer = computed(() => {
  const p = pub.value
  return !!p && p.timer.visible && p.timer.durationMs > 0 && ['S03', 'S05', 'S06'].includes(p.scene)
})
const timerLeft = computed(() => (pub.value ? timerRemaining(pub.value.timer, now.value) : 0))
// 計時器最後 10 秒每秒一聲（設計交接 §5 countdown）
const timerSec = computed(() => (showTimer.value && pub.value?.timer.status === 'running' ? Math.ceil(timerLeft.value / 1000) : -1))
watch(timerSec, (s, o) => {
  if (s >= 1 && s <= 10 && s !== o && !pub.value?.emergency) cue('tick')
})

const sceneComp = computed(() => (pub.value ? SCENES[pub.value.scene] : null))
</script>

<template>
  <div :class="['p-root', { preview: isPreview, single: isSingle }]">
    <div :class="['stage', { frozen }]" :style="stageStyle" data-testid="stage">
      <component :is="sceneComp" v-if="pub && sceneComp" :key="pub.scene + ':' + pub.sessionId" :pub="pub" />
      <div v-else class="layer bg waiting">
        <div class="wait-text">
          <div class="gold en">MERRY CHRISTMAS 2026</div>
          <p>等待主持人控制台連線…</p>
        </div>
      </div>
      <canvas ref="fxCanvas" class="layer fx" />
      <LotteryOverlay v-if="pub?.lottery" :lot="pub.lottery" />
      <div v-if="showTimer && pub" class="timer-pos">
        <CountdownRing :remaining="timerLeft" :total="pub.timer.durationMs" :size="210" />
      </div>
      <div ref="curtain" class="curtain" />
      <div v-if="pub?.mode === 'rehearsal'" class="rehearsal-mark">彩排模式</div>
    </div>
    <button v-if="audio && audioState === 'suspended' && !isSingle" class="audio-hint" @click="unlockAudio">🔈 點一下啟用音效</button>
  </div>
</template>

<style scoped>
.waiting { display: grid; place-items: center; background: radial-gradient(ellipse at center, #10213f, #03060f); }
.wait-text { text-align: center; }
.wait-text .gold { font-size: 72px; }
.wait-text p { font-size: 34px; color: #94a3b8; }
.timer-pos { position: absolute; right: 56px; top: 150px; z-index: 45; }
</style>
