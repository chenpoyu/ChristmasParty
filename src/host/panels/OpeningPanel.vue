<script setup lang="ts">
import { computed } from 'vue'
import { useHost } from '../store'
import { openingProgress } from '@/core/state'
import { useNow } from '@/shared/useNow'
const host = useHost()
const now = useNow(100)
const o = computed(() => host.state.opening)
const pct = computed(() => (openingProgress(o.value, now.value) / 20000) * 100)
const sec = computed(() => (openingProgress(o.value, now.value) / 1000).toFixed(1))
const finished = computed(() => o.value.status === 'finished' || pct.value >= 100)
</script>
<template>
  <div class="panel">
    <div class="bar"><div :style="{ width: pct + '%' }" /></div>
    <p>進度 {{ sec }} / 20 秒｜{{ finished ? '已定格主視覺' : o.status === 'playing' ? '播放中' : o.status === 'paused' ? '已暫停' : '尚未播放' }}</p>
    <div class="row">
      <button v-if="o.status === 'ready'" class="primary big" @click="host.run({ type: 'OPENING_PLAY' })">▶ 播放開場 <kbd>Space</kbd></button>
      <button v-else-if="o.status === 'playing' && !finished" class="big" @click="host.run({ type: 'OPENING_PAUSE' })">❚❚ 暫停 <kbd>Space</kbd></button>
      <button v-else-if="o.status === 'paused'" class="primary big" @click="host.run({ type: 'OPENING_RESUME' })">▶ 繼續 <kbd>Space</kbd></button>
      <button :disabled="finished" @click="host.run({ type: 'OPENING_SKIP' })">跳到定格</button>
      <button @click="host.run({ type: 'OPENING_REPLAY' })">重播</button>
    </div>
    <button class="primary big" :disabled="!finished" @click="host.run({ type: 'SCENE_GOTO', scene: 'S03' })">前往暖心午宴 →</button>
    <p class="hint">重播只影響畫面，不改任何活動紀錄。約 20 秒後：「聖誕快樂！先請大家享用午餐。」</p>
  </div>
</template>
<style scoped>
.bar { height: 14px; background: #1e293b; border-radius: 7px; overflow: hidden; }
.bar div { height: 100%; background: linear-gradient(90deg, #b8860b, #f6e27a); }
</style>
