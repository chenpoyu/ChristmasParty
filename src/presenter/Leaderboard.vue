<script setup lang="ts">
import { computed, watch } from 'vue'
import type { PublicBoard } from '@/core/publicView'
import { usePresenter } from './ctx'

/**
 * 積分排行榜覆蓋層（S05／S06 共用）。
 * 只列出有得分的同仁；金色分界線標示得獎名額；同分跨越分界時完整列出並標示「同分決勝」。
 * 每次主持人開啟（seq 改變）重新進場；分數增加的列以 key 變化觸發一次跳動。
 */
const props = defineProps<{ b: PublicBoard }>()
const { fx, booting } = usePresenter()
/** 發獎後得主排在前面（同分決勝或抽籤勝出者可能與落選者同名次），未得獎者不再以金色強調 */
const rows = computed(() => {
  const r = props.b.rows
  return props.b.settled ? [...r.filter((x) => x.winner), ...r.filter((x) => !x.winner)] : r
})
const gold = (r: PublicBoard['rows'][number]) => (props.b.settled ? r.winner : r.inZone && !r.tie)
const lineAfter = computed(() => {
  // 分界線畫在最後一位得獎（或名額內）列之後；同分決勝中則畫在同分群之前
  let idx = -1
  rows.value.forEach((r, i) => {
    if (gold(r)) idx = i
  })
  return idx
})
watch(
  () => props.b.settled,
  (v, o) => {
    if (v && !o && !booting.value) {
      fx.value?.confetti(960, 1080, 160, 0.9)
      fx.value?.firework(480, 260)
      window.setTimeout(() => fx.value?.firework(1440, 240, '#ffd0d6'), 380)
    }
  },
)
</script>

<template>
  <div :key="b.seq" :class="['board-wrap', { instant: booting }]">
    <div class="board">
      <div class="head">
        <h2 class="gold">{{ b.title }}</h2>
        <p class="sub">
          <span>{{ b.final ? (b.settled ? '最終排行榜・得主揭曉' : '最終排行榜・待主持人確認') : '積分排行榜' }}</span>
          <span class="dot">✦</span><span>已完成 {{ b.done }} / {{ b.planned }} 題</span>
          <span class="dot">✦</span><span>前 {{ b.quota }} 名獲得紅色福袋</span>
        </p>
      </div>
      <div v-if="!b.rows.length" class="empty">尚無得分，搶答繼續！</div>
      <ol v-else class="rows">
        <template v-for="(r, i) in rows" :key="r.name">
          <li
            :class="['row', { lead: r.rank === 1 && (!b.settled || r.winner), zone: gold(r), tie: r.tie, win: r.winner, out: b.settled && !r.winner }]"
            :style="{ animationDelay: `${0.15 + i * 0.09}s` }"
          >
            <span class="rank">{{ r.rank }}</span>
            <span class="name">{{ r.name }}</span>
            <span v-if="r.winner" class="tag win">得獎</span>
            <span v-else-if="r.tie" class="tag tie">同分決勝</span>
            <span v-else-if="r.pending" class="tag pend">待確認</span>
            <span :key="r.name + ':' + r.points" class="pts"><b>{{ r.points }}</b><small>分</small></span>
          </li>
          <li v-if="i === lineAfter && i < rows.length - 1" class="cut"><span>得獎名額分界</span></li>
        </template>
      </ol>
      <p v-if="b.tie" class="tie-note">{{ b.tie.names.join('、') }} 同分，爭取最後 {{ b.tie.slots }} 個名額</p>
    </div>
  </div>
</template>

<style scoped>
.board-wrap { position: absolute; inset: 0; z-index: 44; display: flex; align-items: center; justify-content: center; background: radial-gradient(ellipse at center, rgba(3, 8, 20, .55), rgba(0, 0, 0, .82)); animation: fadeIn .4s ease-out both; }
.board { width: 1180px; padding: 40px 56px 36px; border-radius: 30px; background: linear-gradient(180deg, rgba(10, 18, 40, .96), rgba(5, 10, 24, .97)); border: 2px solid rgba(212, 175, 55, .6);
  box-shadow: 0 40px 100px rgba(0, 0, 0, .7), inset 0 1px 0 rgba(255, 243, 184, .25); animation: boardIn .6s cubic-bezier(.2, 1.1, .3, 1) both; }
.head { text-align: center; margin-bottom: 22px; }
.head h2 { margin: 0; font-size: 64px; font-weight: 900; letter-spacing: .05em; }
.sub { margin: 8px 0 0; font-size: 28px; color: #fde68a; font-weight: 700; display: flex; justify-content: center; gap: 14px; }
.sub .dot { color: rgba(212, 175, 55, .7); }
.rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.row { display: flex; align-items: center; gap: 26px; height: 84px; padding: 0 30px; border-radius: 18px; background: rgba(20, 32, 62, .85); border: 2px solid rgba(148, 163, 184, .25);
  font-size: 46px; font-weight: 800; color: #fff8e7; animation: rowIn .5s cubic-bezier(.2, 1.2, .4, 1) both; }
.rank { width: 64px; height: 64px; flex: none; display: grid; place-items: center; border-radius: 50%; font-family: var(--font-en); font-size: 38px; background: #1e293b; color: #e2e8f0; border: 2px solid #475569; }
.name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pts { display: flex; align-items: baseline; gap: 6px; animation: bump .7s cubic-bezier(.2, 1.6, .4, 1) both; }
.pts b { font-family: var(--font-en); font-size: 54px; color: #fff3b8; }
.pts small { font-size: 26px; color: #fde68a; }
.row.zone { border-color: rgba(212, 175, 55, .75); background: linear-gradient(90deg, rgba(90, 68, 14, .75), rgba(20, 32, 62, .85)); }
.row.zone .rank { background: linear-gradient(180deg, #fff3b8, #d4af37); color: #1d1405; border-color: #f6e27a; }
.row.lead { border-color: #f6e27a; box-shadow: 0 0 0 2px rgba(246, 226, 122, .35), 0 0 46px rgba(246, 226, 122, .35); }
.row.lead .name { background: linear-gradient(100deg, #d4af37, #fff3b8 40%, #e3be4d 60%, #f6e27a); -webkit-background-clip: text; background-clip: text; color: transparent; }
.row.tie { border-color: #fca5a5; border-style: dashed; }
.row.out { opacity: .72; }
.tag { font-size: 26px; padding: 4px 14px; border-radius: 10px; font-weight: 900; letter-spacing: .06em; }
.tag.tie { background: #7a1f31; color: #ffe4e6; }
.tag.pend { background: rgba(212, 175, 55, .18); color: #fde68a; border: 1.5px dashed rgba(246, 226, 122, .7); }
.tag.win { background: linear-gradient(180deg, #fff3b8, #d4af37); color: #1d1405; }
.cut { height: 0; border-top: 3px dashed rgba(246, 226, 122, .8); margin: 6px 0; position: relative; animation: rowIn .5s .5s both; }
.cut span { position: absolute; right: 24px; top: -20px; font-size: 22px; padding: 2px 12px; background: #0b1226; color: #fde68a; font-weight: 800; letter-spacing: .1em; }
.empty { text-align: center; font-size: 46px; color: #fde68a; padding: 40px 0; }
.tie-note { text-align: center; margin: 20px 0 0; font-size: 34px; font-weight: 800; color: #ffe4e6; }
.instant, .instant * { animation: none !important; }
@keyframes fadeIn { from { opacity: 0; } }
@keyframes boardIn { from { opacity: 0; transform: translateY(40px) scale(.94); } }
@keyframes rowIn { from { opacity: 0; transform: translateX(-60px); } }
@keyframes bump { 0% { transform: scale(1.5); color: #fff; } 100% { transform: scale(1); } }
</style>
