<script setup lang="ts">
import { computed, watch } from 'vue'
import type { PublicState } from '@/core/publicView'
import { usePresenter } from './ctx'

/**
 * 公平抽籤動畫：結果已由 Host 端在抽籤當下決定並保存；這裡只「演出」既定結果。
 * 動畫時間以 createdAt 計算，重新整理或晚開投影時直接顯示最終結果，不會改變得主。
 */
const props = defineProps<{ lot: NonNullable<PublicState['lottery']> }>()
const { now, fx } = usePresenter()
const SPIN_MS = 4200
const elapsed = computed(() => now.value - props.lot.createdAt)
const done = computed(() => elapsed.value >= SPIN_MS || props.lot.status !== 'drawn')
/** 減速跑馬燈：依時間決定目前亮起的候選（純演出） */
const spot = computed(() => {
  const n = props.lot.candidates.length
  if (done.value || n === 0) return -1
  const t = elapsed.value / SPIN_MS
  const steps = Math.floor(n * 3 + 26 * (1 - Math.pow(1 - t, 3)))
  return steps % n
})
const isWinner = (k: string) => props.lot.winners.includes(k)
watch(done, (d, was) => {
  if (d && !was && fx.value) {
    fx.value.confetti(960, 700, 140)
    fx.value.firework(560, 380)
    fx.value.firework(1360, 380, '#ffd0d6')
  }
})
const winnerLabels = computed(() => props.lot.candidates.filter((c) => isWinner(c.key)).map((c) => c.label))
</script>

<template>
  <div class="lot-overlay">
    <div class="panel glass">
      <h2 class="gold">{{ lot.purpose === 'bingo-tie' ? 'BINGO 同輪公平抽籤' : lot.purpose === 'contest-tie' ? '同分決勝・公平抽籤' : '加碼公平抽籤' }}</h2>
      <p class="sub">{{ lot.candidates.length }} 位候選・抽出 {{ lot.slots }} 位</p>
      <div class="cands" :style="{ gridTemplateColumns: `repeat(${Math.min(5, lot.candidates.length)}, 1fr)` }">
        <div v-for="(c, i) in lot.candidates" :key="c.key" :class="['cand', { spot: i === spot, win: done && isWinner(c.key), lose: done && !isWinner(c.key) }]">
          <b>{{ c.label }}</b>
          <small v-if="c.cardId">卡 {{ c.cardId }}</small>
        </div>
      </div>
      <p v-if="done" class="result">恭喜 <span class="gold">{{ winnerLabels.join('、') }}</span>！</p>
      <p v-else class="result dim">抽籤中…</p>
      <p v-if="lot.status === 'confirmed'" class="stamp">已確認登記</p>
    </div>
  </div>
</template>

<style scoped>
.lot-overlay { position: absolute; inset: 0; z-index: 48; display: grid; place-items: center; background: rgba(2, 4, 12, 0.72); }
.panel { width: 1500px; padding: 50px 70px; text-align: center; }
h2 { margin: 0; font-size: 80px; font-weight: 900; }
.sub { font-size: 38px; color: #e2e8f0; margin: 6px 0 30px; }
.cands { display: grid; gap: 22px; }
.cand { padding: 26px 10px; border-radius: 22px; background: linear-gradient(180deg, #13284a, #0a1428); border: 3px solid rgba(212, 175, 55, 0.35); transition: transform .12s, background .12s, opacity .6s; }
.cand b { display: block; font-size: 50px; font-weight: 900; }
.cand small { font-size: 28px; color: #cbd5e1; }
.cand.spot { background: linear-gradient(180deg, #8a6a14, #4a3608); border-color: #fff3b8; transform: scale(1.08); box-shadow: 0 0 50px rgba(246, 226, 122, .6); }
.cand.win { background: linear-gradient(180deg, #b8243b, #6b1d2c); border-color: #f6e27a; transform: scale(1.12); box-shadow: 0 0 70px rgba(246, 226, 122, .7); }
.cand.lose { opacity: .35; }
.result { font-size: 64px; font-weight: 900; margin: 36px 0 0; }
.result.dim { color: #94a3b8; font-size: 44px; }
.stamp { display: inline-block; margin-top: 14px; font-size: 32px; padding: 6px 26px; border: 3px solid #86efac; color: #86efac; border-radius: 12px; transform: rotate(-3deg); }
</style>
