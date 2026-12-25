<script setup lang="ts">
import { computed } from 'vue'
import { useHost } from './store'
import { ask } from './dialog'
import { revokeAward, renameAward } from './actions'
import { bucketIssued, redIssued, makeupRemaining, activeGreen } from '@/core/state'

const host = useHost()
const s = computed(() => host.state)
const data = computed(() => host.engine!.data)
const quota = computed(() => data.value.config.prizes.red.perSceneQuota)
const buckets = computed(() => [
  { id: 'S04', name: 'Bingo', q: quota.value.S04 },
  { id: 'S05', name: '注音', q: quota.value.S05 },
  { id: 'S06', name: '搶答', q: quota.value.S06 },
] as const)
const awards = computed(() => [...s.value.awards].reverse())
const recentLog = computed(() => s.value.log.slice(-8).reverse())
const values = computed(() => data.value.config.prizes.red)

async function toggleMakeup() {
  if (!s.value.makeup.enabled) {
    const left = makeupRemaining(s.value, data.value)
    const r = await ask({
      title: '開啟加碼補發模式',
      message: `目前可加碼 ${left} 份（全場 ${values.value.count} 份 − 已發 ${redIssued(s.value)} 份 − 尚未結算關卡保留）。\n開啟後，注音／搶答發出的紅袋都記為「加碼」，不受各關配額限制，但全場仍不超過 ${values.value.count} 份。\n請在三關都結束後再開啟。`,
      checks: ['三個遊戲都已結束（或主持人決定結束）'],
    })
    if (!r.ok) return
  }
  host.run({ type: 'MAKEUP_SET', enabled: !s.value.makeup.enabled })
}

async function makeupLottery() {
  const left = makeupRemaining(s.value, data.value)
  const r = await ask({
    title: '加碼公平抽籤',
    message: `可加碼 ${left} 份。請輸入候選人（每行一位，不可重複）。系統以安全亂數不重複抽出，結果先保存再於投影播放；需你確認後才登記。`,
    input: { label: '候選名單', multiline: true, placeholder: '小明\n小華\n…' },
  })
  if (!r.ok) return
  const labels = r.value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)
  const n = await ask({ title: '抽出名額', input: { label: `名額（1–${left}）`, value: String(Math.min(1, left)) } })
  if (!n.ok) return
  host.run({ type: 'MAKEUP_LOTTERY', labels, slots: Number(n.value) }, '已抽籤，請確認結果')
}
</script>

<template>
  <div class="card">
    <h3>紅色福袋　{{ redIssued(s) }} / {{ values.count }}</h3>
    <div class="buckets">
      <div v-for="b in buckets" :key="b.id" class="b">
        <label>{{ b.name }}</label><b>{{ bucketIssued(s, b.id) }} / {{ b.q }}</b>
      </div>
      <div class="b"><label>加碼</label><b>{{ bucketIssued(s, 'MAKEUP') }}</b></div>
    </div>
    <div class="row" style="margin-top: 8px">
      <button :class="{ on: s.makeup.enabled }" @click="toggleMakeup">{{ s.makeup.enabled ? '加碼模式：開' : '開啟加碼模式' }}</button>
      <button :disabled="!s.makeup.enabled || makeupRemaining(s, data) <= 0" :title="makeupRemaining(s, data) <= 0 ? '紅袋已全數發出或保留給尚未結算的關卡' : ''" @click="makeupLottery">加碼抽籤</button>
    </div>
    <p class="hint">實體紅袋組成（僅主持人可見）：{{ values.composition?.map((p) => `${p.valueTwd}×${p.count}`).join('、') }}。實體隨機抽取，系統不預先分配金額或千元得主。</p>
  </div>
  <div class="card ledger">
    <h3>發放紀錄（ledger）</h3>
    <p v-if="!awards.length" class="hint">尚無紅袋發放。</p>
    <table v-else class="list">
      <tr><th>來源</th><th>得主</th><th></th></tr>
      <tr v-for="a in awards" :key="a.awardId" :class="{ revoked: a.status === 'revoked' }">
        <td>{{ a.bucket === 'MAKEUP' ? '加碼' : a.bucket }}｜{{ a.refType === 'card' ? `卡${a.refId}` : a.refType === 'question' ? a.refId : a.refType === 'contest' ? `積分第${a.meta.rank}名${a.meta.viaTiebreak ? '（決勝）' : ''}` : '抽籤' }}</td>
        <td>{{ a.playerLabel }}<span v-if="s.grand.awardId === a.awardId"> 🏆</span></td>
        <td class="acts" v-if="a.status === 'issued'">
          <button @click="renameAward(a)">更名</button>
          <button class="bad" @click="revokeAward(a)">撤銷</button>
        </td>
        <td v-else class="hint">已撤銷</td>
      </tr>
    </table>
  </div>
  <div class="card">
    <h3>綠色福袋　{{ activeGreen(s).length }} / {{ data.config.prizes.green.count }}</h3>
    <p class="hint">S07 揭曉後在中央面板登記。</p>
  </div>
  <div class="card">
    <h3>最近操作</h3>
    <div v-for="l in recentLog" :key="l.rev" class="log">r{{ l.rev }}　{{ l.summary }}</div>
  </div>
</template>

<style scoped>
.buckets { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.b label { display: block; font-size: 12px; color: #94a3b8; }
.b b { font-size: 18px; }
.ledger { max-height: 360px; overflow: auto; }
.acts { display: flex; gap: 4px; justify-content: flex-end; }
.acts { white-space: nowrap; }
.acts button { padding: 3px 8px; font-size: 12px; white-space: nowrap; }
.log { font-size: 12px; color: #cbd5e1; padding: 2px 0; }
</style>
