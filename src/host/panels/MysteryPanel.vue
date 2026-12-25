<script setup lang="ts">
import { computed } from 'vue'
import { useHost } from '../store'
import { ask } from '../dialog'
import { MYSTERY_PHASES } from '@/core/types'
import type { MysteryPhase } from '@/core/types'
import { activeGreen, makeupRemaining } from '@/core/state'

const host = useHost()
const s = computed(() => host.state)
const seats = computed(() => host.engine!.data.config.prizes.green.seatLabels)
const claims = computed(() => new Map(activeGreen(s.value).map((c) => [c.seat, c])))
const names: Record<MysteryPhase, string> = {
  dark: '1 暗燈',
  suspense: '2 懸念：「以為禮物發完了嗎？」',
  santa: '3 聖誕老人登場',
  reveal: '4 請看椅子底下',
  claiming: '5 開放領取（顯示 1–15）',
}
const lines: Record<MysteryPhase, string> = {
  dark: '「等等……你以為聖誕禮物已經發完了嗎？」',
  suspense: '（停頓）「其實聖誕老人早就偷偷來過了！」',
  santa: '（Santa 登場，鈴聲）',
  reveal: '「請低頭看看，你的椅子底下藏著什麼？」',
  claiming: '依號碼領綠袋，先不要拆。',
}
const left = computed(() => makeupRemaining(s.value, host.engine!.data))

async function clickSeat(seat: string) {
  const c = claims.value.get(seat)
  if (c) {
    const r = await ask({ title: `撤銷座號 ${seat} 的綠袋登記？`, message: '僅在登記錯誤或實物已取回時使用。', danger: true, checks: ['實物狀態已確認'] })
    if (r.ok) host.run({ type: 'GREEN_REVOKE', claimId: c.claimId })
    return
  }
  const absent = s.value.green.absentSeats.includes(seat)
  const r = await ask({
    title: `座號 ${seat} 領取綠袋`,
    message: absent ? '此座號已標記未出席（保留袋）。用於座號遺失或站立者補發，一人仍只能領一份。' : '名稱可留空；若填寫，系統會檢查同一人不重複領取。',
    input: { label: '領取人（選填）' },
    checks: absent ? ['使用保留袋補發，此人尚未領過綠袋'] : [],
  })
  if (r.ok) host.run({ type: 'GREEN_CLAIM', seat, playerLabel: r.value, useReserved: absent }, `座號 ${seat} 已領`)
}
function toggleAbsent(seat: string) {
  host.run({ type: 'GREEN_ABSENT', seat, absent: !s.value.green.absentSeats.includes(seat) })
}
</script>

<template>
  <div class="panel">
    <div v-if="left > 0" class="warnbox">紅袋尚餘 {{ left }} 份未發。可先回加碼環節（右側「加碼模式」）或保留，再進行隱藏任務。</div>
    <div class="phases">
      <button v-for="p in MYSTERY_PHASES" :key="p" :class="['big', { primary: s.mystery.phase === p }]" @click="host.run({ type: 'MYSTERY_PHASE', phase: p })">{{ names[p] }}</button>
    </div>
    <div class="okbox">台詞：{{ lines[s.mystery.phase] }}</div>
    <h3>綠色福袋領取（點座號登記；再點一次撤銷）</h3>
    <div class="seats">
      <div v-for="seat in seats" :key="seat" :class="['seat', { claimed: claims.has(seat), absent: s.green.absentSeats.includes(seat) }]">
        <button class="num" @click="clickSeat(seat)">{{ seat }}</button>
        <small>{{ claims.get(seat)?.playerLabel || (claims.has(seat) ? '已領' : s.green.absentSeats.includes(seat) ? '未出席' : '') }}</small>
        <button v-if="!claims.has(seat)" class="mini" @click="toggleAbsent(seat)">{{ s.green.absentSeats.includes(seat) ? '取消未出席' : '未出席' }}</button>
      </div>
    </div>
    <p class="hint">已領 {{ claims.size }} / 15；未出席保留 {{ s.green.absentSeats.length }}。投影要到「4 請看椅子底下」之後才會顯示座號領取格。</p>
  </div>
</template>
<style scoped>
.phases { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
.phases button { font-size: 14px !important; padding: 10px !important; }
h3 { margin: 4px 0 0; font-size: 15px; color: #fcd34d; }
.seats { display: grid; grid-template-columns: repeat(8, 1fr); gap: 8px; }
.seat { display: flex; flex-direction: column; align-items: center; gap: 3px; background: #111c33; border-radius: 10px; padding: 6px; }
.seat .num { font-size: 22px; font-weight: 900; width: 100%; }
.seat.claimed .num { background: #166534; border-color: #22c55e; }
.seat.absent .num { opacity: .5; }
.seat small { font-size: 11px; color: #94a3b8; min-height: 14px; }
.seat .mini { font-size: 11px; padding: 2px 6px; }
</style>
