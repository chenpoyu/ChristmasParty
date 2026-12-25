<script setup lang="ts">
import { useHost } from '../store'
import TimerControls from './TimerControls.vue'
const host = useHost()
</script>
<template>
  <div class="panel">
    <p class="hint">午宴不自動切場。倒數可在投影上顯示或隱藏；約 12:17 預告遊戲，確認紙本卡與筆。</p>
    <TimerControls :presets="[1200, 900, 600, 300]" label="午宴" />
    <div class="row">
      <span class="hint">背景音樂：</span>
      <button :class="{ on: host.state.audio.bgm === 'synth' }" @click="host.run({ type: 'AUDIO_SET', bgm: 'synth' })">原創環境音</button>
      <button :class="{ on: host.state.audio.bgm === 'file' }" @click="host.run({ type: 'AUDIO_SET', bgm: 'file' })">本機音檔</button>
      <button :class="{ on: host.state.audio.bgm === 'off' }" @click="host.run({ type: 'AUDIO_SET', bgm: 'off' })">靜音</button>
    </div>
    <button class="primary big" @click="host.run({ type: 'SCENE_GOTO', scene: 'S04' })">開始第一關：叮叮噹・好運連線 →</button>
  </div>
</template>
