<script setup lang="ts">
import { computed } from 'vue'
import { useHost } from '../store'
import { timerRemaining } from '@/core/state'
import { useNow, fmtClock } from '@/shared/useNow'
const props = defineProps<{ presets: number[]; label?: string }>()
const host = useHost()
const now = useNow(200)
const t = computed(() => host.state.timer)
const rem = computed(() => timerRemaining(t.value, now.value))
const set = (sec: number) => host.run({ type: 'TIMER_SET', durationMs: sec * 1000, label: props.label })
</script>
<template>
  <div class="timer">
    <div :class="['big-time', { zero: t.durationMs > 0 && rem === 0, run: t.status === 'running' }]">{{ t.durationMs > 0 ? fmtClock(rem) : '--:--' }}</div>
    <div class="row">
      <button v-for="p in presets" :key="p" @click="set(p)">{{ p >= 60 ? `${p / 60} 分` : `${p} 秒` }}</button>
    </div>
    <div class="row">
      <button v-if="t.status !== 'running'" class="primary" :disabled="t.durationMs <= 0 || rem <= 0" @click="host.run({ type: t.status === 'paused' ? 'TIMER_RESUME' : 'TIMER_START' })">▶ {{ t.status === 'paused' ? '繼續' : '開始' }}倒數 <kbd>P</kbd></button>
      <button v-else @click="host.run({ type: 'TIMER_PAUSE' })">❚❚ 暫停 <kbd>P</kbd></button>
      <button :disabled="t.durationMs <= 0" @click="host.run({ type: 'TIMER_EXTEND', ms: 10000 })">+10 秒</button>
      <button :disabled="t.durationMs <= 0" @click="set(Math.round(t.durationMs / 1000))">重設</button>
      <button :class="{ on: t.visible }" @click="host.run({ type: 'TIMER_VISIBLE', visible: !t.visible })">{{ t.visible ? '投影顯示倒數' : '投影隱藏倒數' }}</button>
    </div>
    <p v-if="t.durationMs > 0 && rem === 0" class="hint">時間到：系統不會自動揭曉、發獎或換題。</p>
  </div>
</template>
<style scoped>
.big-time { font-size: 44px; font-weight: 900; font-variant-numeric: tabular-nums; color: #e2e8f0; }
.big-time.run { color: #fde68a; }
.big-time.zero { color: #f87171; }
.timer { display: flex; flex-direction: column; gap: 8px; }
</style>
