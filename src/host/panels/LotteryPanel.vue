<script setup lang="ts">
import { computed } from 'vue'
import { useHost } from '../store'
import { ask } from '../dialog'

const host = useHost()
const lot = computed(() => host.state.lotteries.find((l) => l.lotteryId === host.state.activeLotteryId) ?? null)
const winners = computed(() => lot.value?.candidates.filter((c) => lot.value!.winners.includes(c.key)) ?? [])

async function confirm() {
  const l = lot.value!
  const r = await ask({
    title: '確認抽籤得主並登記',
    message: `得主：${winners.value.map((w) => w.label + (w.cardId ? `（卡${w.cardId}）` : '')).join('、')}\n${l.purpose === 'contest-tie' ? '確認後計入同分決勝名額；發獎仍需在結算區按「確認發獎」。' : '確認後將各發一份紅袋。'}`,
    checks: ['投影已公布抽籤結果，現場無異議'],
    confirmText: '登記得主',
  })
  if (r.ok) host.run({ type: 'LOTTERY_CONFIRM', lotteryId: l.lotteryId }, '已登記抽籤得主')
}
async function cancel() {
  const r = await ask({
    title: '取消這次抽籤？',
    message: '取消會保留紀錄（可稽核）。只在系統故障改用實體抽籤時使用；不得為了改變結果而重抽。',
    danger: true,
    checks: ['改用實體猜拳或抽籤備援，結果將由主持人手動登記'],
    confirmText: '取消抽籤',
  })
  if (r.ok) host.run({ type: 'LOTTERY_CANCEL', lotteryId: lot.value!.lotteryId })
}
</script>

<template>
  <div v-if="lot" class="card lottery">
    <h3>🎲 {{ lot.purpose === 'bingo-tie' ? 'Bingo 同輪公平抽籤' : lot.purpose === 'contest-tie' ? '同分決勝公平抽籤' : '加碼公平抽籤' }}｜{{ lot.candidates.length }} 取 {{ lot.slots }}｜{{ lot.status === 'drawn' ? '待確認' : lot.status === 'confirmed' ? '已登記' : '已取消' }}</h3>
    <p>結果（已保存，重新整理不會改變）：<b class="w">{{ winners.map((w) => w.label + (w.cardId ? `（卡${w.cardId}）` : '')).join('、') }}</b></p>
    <p class="hint">候選：{{ lot.candidates.map((c) => c.label).join('、') }}</p>
    <div class="row">
      <button v-if="lot.status === 'drawn'" class="good big" @click="confirm">✔ 確認並登記得主</button>
      <button v-if="lot.status === 'drawn'" @click="cancel">取消（改實體備援）…</button>
      <button @click="host.run({ type: 'LOTTERY_VISIBLE', lotteryId: lot.lotteryId, visible: !lot.visible })">{{ lot.visible ? '關閉投影抽籤畫面' : '在投影顯示抽籤畫面' }}</button>
    </div>
  </div>
</template>
<style scoped>
.lottery { border-color: #d4af37; background: #1f1a08; }
.w { color: #fde68a; font-size: 20px; }
</style>
