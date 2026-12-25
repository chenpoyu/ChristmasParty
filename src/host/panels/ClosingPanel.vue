<script setup lang="ts">
import { useHost } from '../store'
const host = useHost()
</script>
<template>
  <div class="panel">
    <p class="hint">致謝後進入合照模式：凍結雪花、粒子與轉場，只保留標題與日期。</p>
    <button :class="['big', host.state.closing.photoMode ? 'good' : 'primary']" @click="host.run({ type: 'PHOTO_MODE', on: !host.state.closing.photoMode })">
      {{ host.state.closing.photoMode ? '📷 合照模式中（按此離開）' : '📷 進入合照模式' }}
    </button>
    <div class="warnbox">活動結束後：匯出活動紀錄 CSV（維護 ⚙），活動小組清點未發禮券與實物。</div>
  </div>
</template>
