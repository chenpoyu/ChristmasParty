<script setup lang="ts">
import { computed, ref } from 'vue'
import { useHost } from '../store'
import { ask } from '../dialog'
import { activeRoster, MAX_ROSTER } from '@/core/state'
import type { Participant } from '@/core/types'

/** 參賽同仁名冊（S05／S06 共用）。不預填真實姓名；彩排可一鍵填入測試名稱。 */
const host = useHost()
const s = computed(() => host.state)
const list = computed(() => activeRoster(s.value))
const name = ref('')
const hasRecord = (p: Participant) => s.value.attempts.some((a) => a.participantId === p.participantId)

function add() {
  const n = name.value.trim()
  if (!n) return
  if (host.run({ type: 'ROSTER_ADD', name: n })) name.value = ''
}
async function rename(p: Participant) {
  const r = await ask({ title: `更名：${p.name}`, message: '只改顯示名稱；同一位同仁的積分紀錄不受影響（以 participantId 辨識）。', input: { label: '姓名或暱稱', value: p.name } })
  if (r.ok && r.value.trim()) host.run({ type: 'ROSTER_RENAME', participantId: p.participantId, name: r.value }, '已更名')
}
async function remove(p: Participant) {
  const r = await ask({ title: `從名冊移除 ${p.name}？`, message: '尚無作答紀錄才可移除；名冊紀錄保留於匯出檔。', danger: true })
  if (r.ok) host.run({ type: 'ROSTER_REMOVE', participantId: p.participantId }, '已移除')
}
function fillTest() {
  const used = new Set(list.value.map((p) => p.name))
  for (let i = 1; list.value.length < 8 && i <= 15; i++) {
    const n = `測試${String(i).padStart(2, '0')}`
    if (!used.has(n)) host.run({ type: 'ROSTER_ADD', name: n })
  }
}
</script>

<template>
  <div class="card roster">
    <h3>參賽同仁名冊　{{ list.length }} / {{ MAX_ROSTER }}</h3>
    <form class="row" @submit.prevent="add">
      <input v-model="name" data-testid="roster-input" placeholder="姓名或暱稱，按 Enter 新增" maxlength="12" :disabled="list.length >= MAX_ROSTER" />
      <button class="primary" type="submit" :disabled="!name.trim() || list.length >= MAX_ROSTER">新增</button>
      <button v-if="s.mode === 'rehearsal'" type="button" @click="fillTest">填入測試名稱</button>
    </form>
    <div class="chips">
      <span v-for="p in list" :key="p.participantId" class="pchip">
        {{ p.name }}
        <button type="button" title="更名" @click="rename(p)">✎</button>
        <button type="button" title="移除" :disabled="hasRecord(p)" @click="remove(p)">✕</button>
      </span>
      <span v-if="!list.length" class="hint">尚未建立名冊。注音與搶答計分前請先新增同仁（不預填任何真實姓名）。</span>
    </div>
    <p class="hint">名冊與 S07 實體椅號無關，也不會出現在投影上；只有得分的同仁會出現在排行榜。</p>
  </div>
</template>

<style scoped>
.roster input { flex: 1; min-width: 180px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.pchip { display: inline-flex; align-items: center; gap: 2px; background: #1e293b; border: 1px solid #334155; border-radius: 999px; padding: 2px 4px 2px 12px; font-weight: 700; }
.pchip button { padding: 2px 6px !important; font-size: 12px !important; background: transparent !important; border: 0 !important; color: #94a3b8 !important; }
</style>
