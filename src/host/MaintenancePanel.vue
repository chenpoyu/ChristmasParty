<script setup lang="ts">
import { computed, ref } from 'vue'
import { useHost } from './store'
import { ask, toast } from './dialog'
import { listBackups } from '@/sync/storage'
import { buildCsv } from '@/core/exportCsv'
import { routeUrl } from '@/route'
import type { EventState, Mode } from '@/core/types'

const props = defineProps<{ mode: Mode }>()
defineEmits<{ close: [] }>()
const host = useHost()
const s = computed(() => host.state)
const backups = ref(listBackups(props.mode).slice(0, 12))

function download(name: string, text: string, type: string) {
  const blob = new Blob([text], { type })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)

function exportJson() {
  download(`xmas26-${props.mode}-r${s.value.revision}-${stamp()}.json`, JSON.stringify(s.value, null, 2), 'application/json')
}
function exportCsv() {
  download(`xmas26-${props.mode}-awards-${stamp()}.csv`, buildCsv(s.value), 'text/csv')
}
async function importJson(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  ;(e.target as HTMLInputElement).value = ''
  if (!file) return
  let snap: EventState
  try {
    snap = JSON.parse(await file.text())
  } catch {
    return toast('檔案不是有效 JSON', 'error')
  }
  const r = await ask({
    title: '匯入快照',
    message: `將以檔案內容（r${snap.revision}，${snap.awards?.length ?? 0} 筆紅袋紀錄）取代目前狀態。`,
    danger: true,
    checks: ['我已先匯出目前狀態'],
  })
  if (!r.ok) return
  const res = host.engine!.importSnapshot(snap)
  res.ok ? toast('已匯入', 'ok') : toast(res.error!, 'error')
}
async function restore(b: { state: EventState }) {
  const r = await ask({
    title: `還原到 r${b.state.revision}`,
    message: '還原會讓之後的紀錄（含抽號、發獎）一起消失。只在確認目前狀態錯誤時使用。',
    danger: true,
    checks: ['我已先匯出目前狀態', '我了解還原後的獎品紀錄必須與實物重新對帳'],
  })
  if (!r.ok) return
  const res = host.engine!.importSnapshot(b.state)
  res.ok ? toast('已還原', 'ok') : toast(res.error!, 'error')
  backups.value = listBackups(props.mode).slice(0, 12)
}
function resync() {
  const r = host.engine!.resync()
  r.ok ? toast('已用權威狀態重送投影', 'ok') : toast(r.error!, 'error')
}
async function reset() {
  const live = props.mode === 'live'
  const r = await ask({
    title: live ? '重設「正式場」' : '重設彩排',
    message: '會清除全部抽號、得獎、綠袋紀錄並建立新場次。系統會先自動下載一份匯出檔。',
    danger: true,
    checks: live ? ['目前沒有進行中的正式活動', '已確認實物紅綠袋與紀錄無需保留'] : [],
    requireText: live ? '重設正式場' : undefined,
    confirmText: '重設',
  })
  if (!r.ok) return
  exportJson()
  const res = host.engine!.reset()
  res.ok ? toast('已重設', 'ok') : toast(res.error!, 'error')
}
function bgm(v: 'synth' | 'off' | 'file') {
  host.run({ type: 'AUDIO_SET', bgm: v })
}
</script>

<template>
  <div class="maint">
    <div class="head">
      <h3>維護與備援（{{ mode === 'live' ? '正式場' : '彩排' }}）</h3>
      <button @click="$emit('close')">關閉</button>
    </div>
    <section>
      <h4>投影同步</h4>
      <div class="row">
        <button @click="resync">以權威狀態重送投影</button>
        <button @click="host.run({ type: 'AUDIO_TEST' })">投影端測試音效</button>
      </div>
    </section>
    <section>
      <h4>音量與背景音樂</h4>
      <div class="row">
        <label>主音量 <input type="range" min="0" max="1" step="0.05" :value="s.audio.master" @change="host.run({ type: 'AUDIO_SET', master: Number(($event.target as HTMLInputElement).value) })" /></label>
        <button :class="{ on: s.audio.bgm === 'synth' }" @click="bgm('synth')">原創環境音</button>
        <button :class="{ on: s.audio.bgm === 'file' }" @click="bgm('file')">本機音檔</button>
        <button :class="{ on: s.audio.bgm === 'off' }" @click="bgm('off')">背景音樂靜音</button>
      </div>
      <p class="hint">本機音檔：放在 dist/assets/audio/dining.mp3、closing.mp3（需合法授權）；找不到時自動改用原創環境音。</p>
    </section>
    <section>
      <h4>匯出 / 匯入</h4>
      <div class="row">
        <button @click="exportJson">匯出完整快照 JSON</button>
        <button @click="exportCsv">匯出活動紀錄 CSV</button>
        <label class="file">匯入快照 JSON<input type="file" accept="application/json,.json" @change="importJson" /></label>
      </div>
    </section>
    <section>
      <h4>自動備份（最近 12 份）</h4>
      <table class="list">
        <tr v-for="b in backups" :key="b.state.revision"><td>r{{ b.state.revision }}</td><td>{{ new Date(b.savedAt).toLocaleTimeString('zh-TW', { hour12: false }) }}</td><td>{{ b.state.scene }}</td><td>紅袋 {{ b.state.awards.filter((a) => a.status === 'issued').length }}</td><td><button @click="restore(b)">還原</button></td></tr>
      </table>
    </section>
    <section>
      <h4>場次</h4>
      <p class="hint">sessionId：{{ s.sessionId }}｜writerEpoch：{{ s.writerEpoch }}</p>
      <div class="row">
        <a :href="routeUrl('host', mode === 'live' ? 'rehearsal' : 'live')">切換到{{ mode === 'live' ? '彩排' : '正式場' }}控制台</a>
        <button class="bad" @click="reset">重設{{ mode === 'live' ? '正式場' : '彩排' }}…</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.maint { position: fixed; right: 16px; top: 64px; width: 560px; max-height: calc(100vh - 90px); overflow: auto; background: #0b1222; border: 1px solid #475569; border-radius: 14px; padding: 16px 18px; z-index: 60; box-shadow: 0 20px 60px #000c; }
.head { display: flex; justify-content: space-between; align-items: center; }
h3 { margin: 0; }
h4 { margin: 14px 0 8px; color: #fcd34d; }
.file { border: 1px solid #334155; border-radius: 8px; padding: 8px 12px; cursor: pointer; }
.file input { display: none; }
a { color: #93c5fd; }
</style>
