<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Route } from '@/route'
import { routeUrl } from '@/route'
import { SCENE_IDS } from '@/core/types'
import type { SceneId } from '@/core/types'
import { redIssued, activeGreen, timerRemaining, openingProgress } from '@/core/state'
import { useHost } from './store'
import { dialogState, toast, toasts } from './dialog'
import { useNow, fmtClock, SCENE_NAMES } from '@/shared/useNow'
import DialogBox from './DialogBox.vue'
import LedgerPanel from './LedgerPanel.vue'
import MaintenancePanel from './MaintenancePanel.vue'
import StandbyPanel from './panels/StandbyPanel.vue'
import OpeningPanel from './panels/OpeningPanel.vue'
import DiningPanel from './panels/DiningPanel.vue'
import BingoPanel from './panels/BingoPanel.vue'
import QAPanel from './panels/QAPanel.vue'
import MysteryPanel from './panels/MysteryPanel.vue'
import FinalePanel from './panels/FinalePanel.vue'
import ClosingPanel from './panels/ClosingPanel.vue'
import LotteryPanel from './panels/LotteryPanel.vue'

const props = defineProps<{ route: Route }>()
const host = useHost()
const ready = ref(false)
const showMaint = ref(false)
const single = ref(props.route.single)
const now = useNow(250)

onMounted(async () => {
  document.title = `${props.route.mode === 'live' ? '【正式】' : '【彩排】'}主持人控制台｜歡樂聖誕 2026`
  await host.start(props.route.mode)
  ready.value = true
  window.addEventListener('keydown', onKey)
  window.addEventListener('message', onFrameKey)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('message', onFrameKey)
  host.engine?.stop()
})

const s = computed(() => host.state)
const cfg = computed(() => host.engine!.data.config)
const isWriter = computed(() => host.role === 'writer')
const sceneCfg = (id: SceneId) => cfg.value.scenes.find((x) => x.id === id)!

const presenter = computed(() => [...(host.engine?.presenters.values() ?? [])].find((p) => p.role === 'presenter'))
const presenterSync = computed(() => {
  const p = presenter.value
  if (!p) return { cls: 'bad', text: '投影未連線' }
  if (p.sessionId !== s.value.sessionId || p.rev !== s.value.revision) return { cls: 'warn', text: `投影版本落後 r${p.rev}` }
  return { cls: 'good', text: `投影同步 r${p.rev}` }
})
const audioText = computed(() => {
  const a = presenter.value?.audio
  return a === 'running' ? '音效可用' : a === 'suspended' ? '音效未啟用（請在投影視窗點一下）' : a === 'muted' ? '已靜音' : '音效狀態未知'
})

const clock = computed(() => new Date(now.value).toLocaleTimeString('zh-TW', { hour12: false }))
const sinceNoon = computed(() => {
  const d = new Date(now.value)
  const noon = new Date(d)
  noon.setHours(12, 0, 0, 0)
  const diff = d.getTime() - noon.getTime()
  return diff >= 0 ? `活動經過 ${fmtClock(diff)}` : `距 12:00 ${fmtClock(-diff)}`
})

function goto(scene: SceneId) {
  host.run({ type: 'SCENE_GOTO', scene })
}
function step(delta: number) {
  const i = SCENE_IDS.indexOf(s.value.scene) + delta
  if (i >= 0 && i < SCENE_IDS.length) goto(SCENE_IDS[i])
}
function estop() {
  if (s.value.emergency.stopped) host.run({ type: 'EMERGENCY_RESUME' }, '已解除緊急停止')
  else host.run({ type: 'EMERGENCY_STOP' }, '緊急停止：音效、動畫、計時已暫停')
}
function toggleMute() {
  host.run({ type: 'AUDIO_SET', muted: !s.value.audio.muted })
}
async function takeover() {
  const r = await host.engine!.takeover()
  if (r.ok) toast('已接管控制', 'ok')
  else toast(r.error ?? '接管失敗', 'error')
}

/** 目前場景的「主要安全操作」（Space）：不重設、不發獎 */
function primary() {
  const st = s.value
  switch (st.scene) {
    case 'S01':
      // 立即開始活動（重複按由 reducer 冪等處理）
      host.run({ type: 'START_NOW' }, '開場播放中')
      break
    case 'S02':
      // 剛開始播放 1.5 秒內忽略 Space，避免連按把剛啟動的開場暫停
      if (st.opening.status === 'playing' && Date.now() - (st.opening.startedAt ?? 0) < 1_500) break
      if (st.opening.status === 'playing') host.run({ type: 'OPENING_PAUSE' })
      else if (st.opening.status === 'paused') host.run({ type: 'OPENING_RESUME' })
      else if (st.opening.status === 'ready') host.run({ type: 'OPENING_PLAY' })
      break
    case 'S04':
      host.run({ type: 'BINGO_DRAW' })
      break
    case 'S05':
    case 'S06':
      togglePause()
      break
  }
}
function togglePause() {
  const st = s.value
  if (st.scene === 'S02') return primary()
  const t = st.timer
  if (t.status === 'running') host.run({ type: 'TIMER_PAUSE' })
  else if (t.status === 'paused') host.run({ type: 'TIMER_RESUME' })
  else if (t.status === 'idle' && t.durationMs > 0) host.run({ type: 'TIMER_START' })
}

function onKey(e: KeyboardEvent) {
  if (dialogState.open) return
  const el = e.target as HTMLElement
  const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
  if (e.key === 'Escape') {
    if (!s.value.emergency.stopped) {
      e.preventDefault()
      host.run({ type: 'EMERGENCY_STOP' }, '緊急停止（ESC）')
    }
    return
  }
  if (typing || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return
  if (e.code === 'Space') {
    e.preventDefault()
    if (el?.tagName === 'BUTTON') (el as HTMLButtonElement).blur()
    primary()
  } else if (e.key === 'ArrowRight') step(1)
  else if (e.key === 'ArrowLeft') step(-1)
  else if (e.key === 'p' || e.key === 'P') togglePause()
  else if (e.key === 'm' || e.key === 'M') toggleMute()
  else if (e.key === 'f' || e.key === 'F') {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen().catch(() => {})
  } else if (e.key === 'h' || e.key === 'H') single.value = !single.value
}

/** 單螢幕模式：投影 iframe 取得焦點時把按鍵轉給 Host（同源才接受） */
function onFrameKey(e: MessageEvent) {
  if (e.origin !== location.origin || !e.data || e.data.t !== 'xmas26-key') return
  const k = e.data as { key: string; code: string; repeat: boolean }
  onKey(new KeyboardEvent('keydown', { key: k.key, code: k.code, repeat: k.repeat }))
}

function openPresenter() {
  window.open(routeUrl('presenter', props.route.mode), `xmas26-presenter-${props.route.mode}`, 'popup=yes,width=1280,height=720')
}
const previewUrl = computed(() => routeUrl('presenter', props.route.mode, single.value ? { single: '1' } : { preview: '1' }))

const timerText = computed(() => {
  const t = s.value.timer
  if (t.durationMs <= 0) return '—'
  return `${fmtClock(timerRemaining(t, now.value))}${t.status === 'running' ? '' : t.status === 'paused' ? '（暫停）' : '（未開始）'}`
})
const openingPct = computed(() => Math.round((openingProgress(s.value.opening, now.value) / 20000) * 100))
</script>

<template>
  <div v-if="ready" :class="['host', route.mode, { single, stopped: s.emergency.stopped }]">
    <header class="top">
      <div class="brand">
        <span :class="['mode', route.mode]">{{ route.mode === 'live' ? '正式 LIVE' : '彩排 REHEARSAL' }}</span>
        <b>歡樂聖誕・好禮滿載｜主持人控制台</b>
      </div>
      <div class="status">
        <span :class="['pill', isWriter ? 'good' : 'bad']">{{ isWriter ? '控制中' : '唯讀' }}</span>
        <button v-if="!isWriter" class="takeover" @click="takeover">接管控制</button>
        <span :class="['pill', presenterSync.cls]">{{ presenterSync.text }}</span>
        <span class="pill">{{ audioText }}</span>
        <span class="clock">{{ clock }}</span>
        <span class="since">{{ sinceNoon }}</span>
      </div>
      <div class="actions">
        <button class="ghost" :class="{ on: s.audio.muted }" @click="toggleMute">{{ s.audio.muted ? '🔇 已靜音' : '🔊 音效' }} <kbd>M</kbd></button>
        <button class="ghost" @click="showMaint = !showMaint">維護 ⚙</button>
        <button class="estop" @click="estop">
          {{ s.emergency.stopped ? '▶ 解除緊急停止' : '■ 緊急停止' }} <kbd>ESC</kbd>
        </button>
      </div>
    </header>

    <div v-if="host.engine?.notice" class="notice">{{ host.engine.notice }}</div>
    <div v-if="s.emergency.stopped" class="stopbar">緊急停止中：音效、動畫、計時、抽號已暫停。確認後按「解除緊急停止」，再分別恢復計時或開場。</div>

    <nav class="rail">
      <button
        v-for="id in SCENE_IDS"
        :key="id"
        :class="['scene', { cur: s.scene === id, done: s.sceneEnteredAt && SCENE_IDS.indexOf(id) < SCENE_IDS.indexOf(s.scene) }]"
        @click="goto(id)"
      >
        <small>{{ id }}｜{{ sceneCfg(id).plannedStart ?? '—' }}</small>
        <span>{{ SCENE_NAMES[id] }}</span>
      </button>
    </nav>

    <main class="grid">
      <aside class="left">
        <div class="preview">
          <iframe :src="previewUrl" title="投影預覽" />
        </div>
        <div class="row small">
          <button @click="openPresenter">開啟投影視窗</button>
          <button @click="single = !single">單螢幕模式 <kbd>H</kbd></button>
        </div>
        <div class="card stats">
          <div><label>計時</label><b>{{ timerText }}</b></div>
          <div v-if="s.scene === 'S02'"><label>開場</label><b>{{ openingPct }}%</b></div>
          <div><label>紅袋</label><b>{{ redIssued(s) }} / {{ cfg.prizes.red.count }}</b></div>
          <div><label>綠袋</label><b>{{ activeGreen(s).length }} / {{ cfg.prizes.green.count }}</b></div>
          <div><label>Bingo</label><b>{{ s.bingo.drawn.length }} / 50 球</b></div>
          <div><label>版本</label><b>r{{ s.revision }}</b></div>
        </div>
        <p class="keys"><kbd>Space</kbd> 主要操作　<kbd>←</kbd><kbd>→</kbd> 切場　<kbd>P</kbd> 暫停/繼續　<kbd>M</kbd> 靜音　<kbd>F</kbd> 全螢幕</p>
      </aside>

      <section class="center">
        <h2>{{ s.scene }}｜{{ SCENE_NAMES[s.scene] }}</h2>
        <LotteryPanel />
        <StandbyPanel v-if="s.scene === 'S01'" />
        <OpeningPanel v-else-if="s.scene === 'S02'" />
        <DiningPanel v-else-if="s.scene === 'S03'" />
        <BingoPanel v-else-if="s.scene === 'S04'" />
        <QAPanel v-else-if="s.scene === 'S05'" game="zhuyin" :key="'zh'" />
        <QAPanel v-else-if="s.scene === 'S06'" game="quiz" :key="'qz'" />
        <MysteryPanel v-else-if="s.scene === 'S07'" />
        <FinalePanel v-else-if="s.scene === 'S08'" />
        <ClosingPanel v-else-if="s.scene === 'S09'" />
        <div class="nav-next">
          <button :disabled="s.scene === 'S01'" @click="step(-1)">← 上一場</button>
          <button :disabled="s.scene === 'S09'" class="next" @click="step(1)">下一場 →</button>
        </div>
      </section>

      <aside class="right">
        <LedgerPanel />
      </aside>
    </main>

    <MaintenancePanel v-if="showMaint" :mode="route.mode" @close="showMaint = false" />
    <DialogBox />
    <div class="toasts">
      <div v-for="t in toasts" :key="t.id" :class="['toast', t.kind]">{{ t.text }}</div>
    </div>
  </div>
  <div v-else class="loading">載入中…</div>
</template>

<style src="./host.css"></style>
