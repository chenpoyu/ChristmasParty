<script setup lang="ts">
import { computed } from 'vue'
import { useHost } from '../store'
import { useNow, fmtClock } from '@/shared/useNow'
import RosterPanel from './RosterPanel.vue'

const host = useHost()
const now = useNow(250)
const st = computed(() => host.state.standby)
const target = computed(() => {
  if (st.value.targetAt) return st.value.targetAt
  const d = new Date(now.value)
  d.setHours(12, 0, 0, 0)
  return d.getTime()
})
const left = computed(() => target.value - now.value)
const targetText = computed(() => new Date(target.value).toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit' }))
/** 立即開始：由權威狀態一次切到 S02 並開始播放；重複點擊由 reducer 冪等處理 */
function startNow() {
  host.run({ type: 'START_NOW' }, '開場播放中')
}
</script>
<template>
  <div class="panel">
    <div class="card cd">
      <div>
        <label>待機倒數（目標 {{ targetText }}{{ st.delayedMs ? `，已延後 ${Math.round(st.delayedMs / 60000)} 分` : '' }}）</label>
        <b>{{ left > 0 ? fmtClock(left) : '時間已到' }}</b>
      </div>
      <div class="row">
        <button @click="host.run({ type: 'STANDBY_DELAY', ms: 300_000 }, '倒數已延後 5 分鐘')">延後 5 分鐘</button>
        <button :disabled="!st.targetAt" @click="host.run({ type: 'STANDBY_RESET' })">恢復 12:00</button>
      </div>
    </div>
    <button class="primary big start" data-testid="start-now" @click="startNow">▶ 立即開始活動</button>
    <p class="hint">不需等倒數歸零：直接進入 S02，完整播放 20 秒開場動畫與音樂。倒數歸零也不會自動開始。</p>
    <div class="row">
      <button @click="host.run({ type: 'AUDIO_TEST' }, '已送出測試音效')">投影端測試音效</button>
    </div>
    <div class="warnbox">台詞：「各位夥伴，中午好！……歡迎大家來到——歡樂聖誕・好禮滿載！」然後按「立即開始活動」。</div>
    <RosterPanel />
  </div>
</template>
<style scoped>
.cd { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.cd label { display: block; font-size: 13px; color: #94a3b8; }
.cd b { font-size: 34px; font-variant-numeric: tabular-nums; color: #fde68a; }
.start { font-size: 28px !important; min-height: 84px !important; }
</style>
