<script setup lang="ts">
import { computed, ref } from 'vue'
import { useHost } from '../store'
import { ask, toast } from '../dialog'
import { normalizeCardId, lineLabel } from '@/core/bingo'
import { activeAwards } from '@/core/state'

const host = useHost()
const s = computed(() => host.state)
const b = computed(() => s.value.bingo)
const drawn = computed(() => new Set(b.value.drawn.map((d) => d.number)))
const last = computed(() => b.value.drawn.at(-1)?.number ?? null)
const winners = computed(() => activeAwards(s.value).filter((a) => a.refType === 'card'))
const slots = computed(() => Math.max(0, 3 - winners.value.length))
const candidates = computed(() => b.value.checks.filter((c) => c.status === 'valid'))
const recentChecks = computed(() => b.value.checks.filter((c) => c.status !== 'dismissed').slice(-6).reverse())
const cardInput = ref('')
const nameInput = ref('')
const lastCheck = computed(() => b.value.checks.at(-1) ?? null)
const lastCheckCard = computed(() => (lastCheck.value ? host.engine!.data.cardSet.cards.find((c) => c.cardId === lastCheck.value!.cardId) : null))
const lotteryPending = computed(() => s.value.lotteries.some((l) => l.lotteryId === s.value.activeLotteryId && l.status === 'drawn'))

function draw() {
  host.run({ type: 'BINGO_DRAW' })
}
function check() {
  const id = normalizeCardId(cardInput.value)
  if (!id) return toast('請輸入卡號', 'error')
  if (!nameInput.value.trim()) return toast('請輸入持卡人名稱', 'error')
  if (host.run({ type: 'BINGO_CHECK', cardId: id, playerLabel: nameInput.value })) {
    cardInput.value = ''
    nameInput.value = ''
  }
}
async function award(checkId: string, label: string, cardId: string) {
  const r = await ask({
    title: `登記 Bingo 得主：${label}（卡 ${cardId}）`,
    message: '確認後請得主從紅袋池自行抽一袋，先不要拆。',
    checks: ['已核對紙本卡號與五個號碼', '同一輪其他喊 BINGO 的人都已核對'],
    confirmText: '登記並發紅袋',
  })
  if (r.ok) host.run({ type: 'BINGO_AWARD', checkId }, `已登記 ${label}`)
}
async function tieLottery() {
  const list = candidates.value
  const r = await ask({
    title: `公平抽籤：${list.length} 位有效候選，剩 ${slots.value} 個名額`,
    message: `候選人：\n${list.map((c) => `・卡 ${c.cardId}　${c.playerLabel}`).join('\n')}\n\n系統以安全亂數不重複抽出 ${slots.value} 位，結果先保存，再於投影播放抽籤動畫。`,
    checks: ['候選名單正確，且每位都已核對通過', '剩餘名額正確'],
    confirmText: '開始抽籤',
  })
  if (r.ok) host.run({ type: 'BINGO_TIE_LOTTERY', checkIds: list.map((c) => c.checkId) }, '已抽籤，投影播放中')
}
async function dismiss(checkId: string) {
  host.run({ type: 'BINGO_CHECK_DISMISS', checkId })
}
async function manual() {
  const r = await ask({
    title: '手動登錄備用叫號',
    message: '僅在投影或抽號故障、改用主持人 PDF 叫號籤時使用。號碼必須是尚未抽過的 1–50。',
    input: { label: '號碼', placeholder: '例如 17' },
  })
  if (r.ok) host.run({ type: 'BINGO_MANUAL', number: Number(r.value) }, `已登錄 ${r.value}`)
}
async function undo() {
  if (last.value === null) return
  const r = await ask({
    title: `撤銷最後一球 ${last.value}？`,
    message: '只在號碼尚未對外公開、無人圈選，或現場已清楚更正，且沒有得獎依賴時使用。',
    danger: true,
    checks: ['現場已更正，沒有人依此號碼得獎'],
    confirmText: '撤銷這一球',
  })
  if (r.ok) host.run({ type: 'BINGO_UNDO_LAST', confirmCorrected: true }, '已撤銷')
}
</script>

<template>
  <div class="panel bingo">
    <div class="top-row">
      <button class="primary big draw" :disabled="!!b.pending || b.paused || s.emergency.stopped || lotteryPending || b.drawn.length >= 50" @click="draw">
        {{ b.pending ? '抽號中…' : b.drawn.length >= 50 ? '已抽完 50 球' : `● 抽第 ${b.drawn.length + 1} 球` }} <kbd>Space</kbd>
      </button>
      <div class="last">
        <label>最新號碼</label>
        <b>{{ b.pending ? '…' : last ?? '—' }}</b>
      </div>
      <div class="toggles">
        <button :class="{ on: b.fastMode }" @click="host.run({ type: 'BINGO_FAST', on: !b.fastMode })">⚡ 快速抽號 {{ b.fastMode ? '開' : '關' }}</button>
        <button :class="{ bad: b.paused }" @click="host.run({ type: 'BINGO_PAUSE', on: !b.paused })">{{ b.paused ? '▶ 恢復抽號' : '❚❚ 暫停抽號' }}</button>
      </div>
    </div>
    <div v-if="b.paused" class="warnbox">{{ b.pauseReason === 'emergency' ? '緊急停止後抽號仍暫停。確認現場可以繼續後，按「恢復抽號」。' : b.pauseReason === 'manual' ? '抽號已暫停。按「恢復抽號」繼續。' : '抽號已暫停（核對中）。核對完所有喊 BINGO 的人後，再按「恢復抽號」。' }}</div>

    <div class="cols">
      <div>
        <div class="board">
          <span v-for="n in 50" :key="n" :class="{ hit: drawn.has(n), last: n === last }">{{ n }}</span>
        </div>
        <p class="hint">已抽 {{ b.drawn.length }} / 50；得主 {{ winners.length }} / 3：{{ winners.map((w) => `${w.playerLabel}（卡${w.refId}）`).join('、') || '尚無' }}</p>
        <div class="row">
          <button @click="manual">手動登錄備用叫號</button>
          <button :disabled="last === null || !!b.pending" @click="undo">撤銷最後一球…</button>
        </div>
      </div>

      <div class="verify card">
        <h3>喊 BINGO → 核對</h3>
        <div class="row">
          <input v-model="cardInput" placeholder="卡號 01–15" style="width: 120px" @keydown.enter="check" />
          <input v-model="nameInput" placeholder="持卡人名稱" style="flex: 1" @keydown.enter="check" />
          <button class="primary" @click="check">核對</button>
        </div>
        <div v-if="lastCheck && lastCheckCard" class="mini">
          <div :class="lastCheck.status === 'valid' || lastCheck.status === 'awarded' ? 'okbox' : 'badbox'">
            卡 {{ lastCheck.cardId }}｜{{ lastCheck.playerLabel }}：
            {{ lastCheck.lines.length ? lastCheck.lines.map(lineLabel).join('、') + ' 成立' : '' }}
            {{ lastCheck.reason ?? '' }}
          </div>
          <div class="grid5">
            <template v-for="(row, r) in lastCheckCard.grid" :key="r">
              <span v-for="(n, c) in row" :key="c" :class="{ hit: drawn.has(n), line: lastCheck.lineNumbers.some((l) => l.includes(n)) }">{{ n }}</span>
            </template>
          </div>
        </div>
        <div v-if="candidates.length" class="cands">
          <p><b>有效且未得獎：{{ candidates.length }} 位</b>（剩 {{ slots }} 個名額）</p>
          <div v-if="candidates.length > slots && slots > 0" class="warnbox">
            同輪有效人數超過剩餘名額，必須公平抽籤。
            <button class="primary" :disabled="lotteryPending" @click="tieLottery">🎲 公平抽籤（{{ candidates.length }} 取 {{ slots }}）</button>
          </div>
          <table class="list">
            <tr v-for="c in candidates" :key="c.checkId">
              <td>卡 {{ c.cardId }}</td><td>{{ c.playerLabel }}</td>
              <td style="text-align: right">
                <button class="good" :disabled="candidates.length > slots || lotteryPending" @click="award(c.checkId, c.playerLabel, c.cardId)">登記得主</button>
                <button @click="dismiss(c.checkId)">移除</button>
              </td>
            </tr>
          </table>
        </div>
        <details>
          <summary class="hint">最近核對紀錄</summary>
          <div v-for="c in recentChecks" :key="c.checkId" class="hint">卡 {{ c.cardId }} {{ c.playerLabel }}：{{ c.status }} {{ c.reason ?? '' }}</div>
        </details>
      </div>
    </div>
  </div>
</template>

<style scoped>
.top-row { display: flex; gap: 14px; align-items: stretch; }
.draw { flex: 1; font-size: 26px !important; }
.last { background: #111c33; border-radius: 10px; padding: 6px 16px; text-align: center; min-width: 120px; }
.last label { display: block; font-size: 12px; color: #94a3b8; }
.last b { font-size: 44px; color: #fde68a; font-variant-numeric: tabular-nums; }
.toggles { display: flex; flex-direction: column; gap: 6px; }
.cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; }
.board { display: grid; grid-template-columns: repeat(10, 1fr); gap: 4px; }
.board span { text-align: center; padding: 7px 0; border-radius: 6px; background: #1e293b; color: #64748b; font-weight: 700; font-variant-numeric: tabular-nums; }
.board span.hit { background: #0e3b2e; color: #fde68a; }
.board span.last { background: #d4af37; color: #1a1405; }
.verify { display: flex; flex-direction: column; gap: 10px; }
.grid5 { display: grid; grid-template-columns: repeat(5, 40px); gap: 3px; margin-top: 8px; }
.grid5 span { text-align: center; padding: 6px 0; background: #1e293b; border-radius: 4px; color: #64748b; font-size: 14px; }
.grid5 span.hit { background: #14532d; color: #fff; }
.grid5 span.line { background: #d4af37; color: #1a1405; font-weight: 800; }
.cands p { margin: 0 0 6px; }
</style>
