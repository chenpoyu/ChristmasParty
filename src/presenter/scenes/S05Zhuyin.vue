<script setup lang="ts">
import { computed, watch } from 'vue'
import type { PublicState } from '@/core/publicView'
import Backdrop from '@/shared/Backdrop.vue'
import { usePresenter } from '../ctx'
import { useJudgeFlash } from '../useJudgeFlash'
import Leaderboard from '../Leaderboard.vue'

/** S05 聖誕密碼：注音卡片翻牌揭曉。答案只在 Host 按「揭曉」後才會進入公開快照。 */
const props = defineProps<{ pub: PublicState }>()
const { fx, booting, frozen } = usePresenter()
const q = computed(() => props.pub.qa.zhuyin)
const chars = computed(() => (q.value?.answer ? Array.from(q.value.answer) : []))
const revealed = computed(() => q.value?.phase === 'revealed')
const n = computed(() => q.value?.code?.length ?? 4)
const tileW = computed(() => Math.min(300, (1360 - (n.value - 1) * 30) / n.value))
function tileX(i: number) {
  const total = n.value * tileW.value + (n.value - 1) * 30
  return 900 - total / 2 + i * (tileW.value + 30) + tileW.value / 2
}
// 揭曉：逐張翻牌（每張 0.16s 間隔），每張翻到正面時金光迸發，最後一張後彩帶
watch(revealed, (r, o) => {
  if (r && !o && !booting.value) {
    for (let i = 0; i < n.value; i++)
      window.setTimeout(() => !frozen.value && fx.value?.sparkle(tileX(i), 250 + tileW.value * 0.6, 26, tileW.value * 0.7), 380 + i * 160)
    window.setTimeout(() => !frozen.value && fx.value?.confetti(960, 1080, 90, 0.8), 450 + n.value * 160)
  }
})
watch(
  () => q.value?.winnerLabel,
  (w, o) => {
    if (w && w !== o && !booting.value) fx.value?.confetti(960, 1080, 150)
  },
)
// 正誤回饋：可取消的短暫顯示（新判定、揭曉、換題時清除）
const flash = useJudgeFlash(q, booting)
const DIFF = { low: '低', mid: '中', high: '高' } as const
const board = computed(() => props.pub.board?.zhuyin ?? null)
/** 得分／決勝／加碼橫幅出現時收起提示（Gate 3：避免橫幅遮住追加提示） */
const bannerOn = computed(() => !!(q.value && ((q.value.scorer && (q.value.kind === 'main' || q.value.kind === 'tiebreak')) || q.value.winnerLabel)))
</script>

<template>
  <div class="scene">
    <Backdrop scene-key="bg.S05" variant="studio" scrim="center" />
    <div class="layer ui">
      <header class="scene-head">
        <h1 class="gold shimmer">聖誕密碼・注音積分戰</h1>
        <span v-if="q?.isWarmup" class="chip">暖身題・不計分</span>
        <span v-else-if="q?.kind === 'tiebreak'" class="chip tb">同分決勝・不計主賽積分</span>
        <span v-else-if="q?.isMakeup" class="chip">加碼題</span>
        <span v-if="q && !q.isWarmup" class="chip">{{ q.category }}</span>
        <span v-if="q && !q.isWarmup && q.difficulty" class="chip pts">{{ DIFF[q.difficulty] }}{{ q.kind === 'tiebreak' ? '難度' : `・${q.points} 分` }}</span>
        <span v-if="q?.order" class="chip">第 {{ q.order.n }} / {{ q.order.total }} 題</span>
      </header>

      <template v-if="q">
        <div :key="q.id" :class="['tiles', { solved: revealed, instant: booting }]" :style="{ '--n': n }">
          <div v-for="(c, i) in q.code" :key="q.id + i" class="tile-in" :style="{ animationDelay: `${0.1 + i * 0.12}s` }">
            <div :class="['tile', { flip: revealed }]" :style="{ transitionDelay: `${i * 0.16}s` }">
              <div class="face front"><i class="orbit" /><span class="zy">{{ c }}</span><i class="scan" :style="{ animationDelay: `${i * 0.25}s` }" /></div>
              <div class="face back"><span class="han">{{ chars[i] ?? '' }}</span><span class="zy-s">{{ c }}</span><i class="glint" :style="{ animationDelay: `${0.5 + i * 0.16}s` }" /></div>
            </div>
          </div>
        </div>
        <div class="status en">{{ revealed ? 'DECODED' : 'DECODING…' }}</div>
        <div v-if="!bannerOn" class="hints">
          <p v-if="q.hint" class="hint"><b>故事</b>{{ q.hint }}</p>
          <p v-if="q.extraHint" class="hint extra"><b>追加</b>{{ q.extraHint }}</p>
        </div>
        <div v-if="q.scorer && q.kind === 'main'" :key="'s' + q.id" class="banner score">{{ q.scorer.name }}　+{{ q.scorer.points }} 分<small>累計 {{ q.scorer.total }} 分</small></div>
        <div v-else-if="q.scorer && q.kind === 'tiebreak'" :key="'t' + q.id" class="banner score" data-testid="tiebreak-banner">{{ q.scorer.name }}　取得得獎名額<small>同分決勝</small></div>
        <div v-else-if="q.winnerLabel" class="banner">加碼：恭喜 {{ q.winnerLabel }}！</div>
        <div v-if="flash" :key="flash.key" :class="['judge', flash.kind]"><span class="mark">{{ flash.kind === 'correct' ? '✔' : '✗' }}</span>{{ flash.name ? `${flash.name} ` : '' }}{{ flash.kind === 'correct' ? '答對了！' : '再想想！' }}</div>
      </template>
      <Leaderboard v-if="board" :b="board" />
      <div v-if="!q && !board" class="idle">
        <p class="gold big">看注音首字，猜出答案！</p>
        <p class="shadow-text">每個注音是一個字的第一個音・低 1 分・中 2 分・高 3 分</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.chip { font-size: 32px; }
.tiles { --w: min(300px, calc((1360px - (var(--n) - 1) * 30px) / var(--n))); position: absolute; left: 900px; top: 250px; transform: translateX(-50%); display: flex; gap: 30px; perspective: 1600px; }
.tile-in { animation: tileIn .6s cubic-bezier(.2, 1.3, .4, 1) both; perspective: 1600px; }
.instant .tile-in { animation: none; }
@keyframes tileIn { from { opacity: 0; transform: translateY(80px) scale(.7) rotateX(50deg); } to { opacity: 1; transform: none; } }
.tile { position: relative; width: var(--w); height: calc(var(--w) * 1.2); transform-style: preserve-3d; transition: transform 1.0s cubic-bezier(.3, 1.3, .5, 1); }
.tile.flip { transform: rotateY(180deg); }
.orbit { position: absolute; inset: 10%; border-radius: 50%; border: 2px dashed rgba(212, 175, 55, .28); animation: orbit 30s linear infinite; }
.orbit::after { content: ''; position: absolute; inset: 14%; border-radius: 50%; border: 1px solid rgba(212, 175, 55, .18); }
@keyframes orbit { to { transform: rotate(360deg); } }
.scan { position: absolute; left: 0; right: 0; top: 0; height: 30%; border-radius: 26px; background: linear-gradient(180deg, rgba(246, 226, 122, 0), rgba(246, 226, 122, .18), rgba(246, 226, 122, 0)); animation: scan 2.6s ease-in-out infinite; }
@keyframes scan { 0% { transform: translateY(-40%); opacity: 0; } 20% { opacity: 1; } 80% { opacity: 1; } 100% { transform: translateY(330%); opacity: 0; } }
.glint { position: absolute; inset: 0; border-radius: 26px; background: linear-gradient(110deg, transparent 35%, rgba(255, 255, 255, .55) 50%, transparent 65%); background-size: 300% 100%; background-position: 120% 0; animation: glint 1.1s ease-out both; }
@keyframes glint { to { background-position: -60% 0; } }
.solved .back { box-shadow: 0 0 0 3px rgba(246, 226, 122, .5), 0 0 60px rgba(246, 226, 122, .35), 0 30px 70px rgba(0, 0, 0, .6); }
.status { position: absolute; left: 0; right: 120px; top: 196px; text-align: center; font-size: 28px; letter-spacing: .5em; color: rgba(253, 230, 138, .75); }
.face { position: absolute; inset: 0; border-radius: 30px; display: flex; flex-direction: column; align-items: center; justify-content: center; backface-visibility: hidden; overflow: hidden;
  box-shadow: 0 30px 70px rgba(0, 0, 0, .6), inset 0 2px 0 rgba(255, 255, 255, .25); }
.front { background: linear-gradient(160deg, #18315c, #0b1630 70%); border: 4px solid #d4af37; }
.back { background: linear-gradient(160deg, #a5172d, #5a0f1e 75%); border: 4px solid #f6e27a; transform: rotateY(180deg); }
.zy { position: relative; font-size: calc(var(--w) * 0.7); font-weight: 900; color: #fff8e7; text-shadow: 0 0 30px rgba(246, 226, 122, .5); line-height: 1; }
.han { font-size: calc(var(--w) * 0.66); font-weight: 900; color: #fff3b8; line-height: 1; text-shadow: 0 6px 20px rgba(0, 0, 0, .5); }
.zy-s { font-size: calc(var(--w) * 0.17); color: #fde68a; margin-top: 6px; }
.hints { position: absolute; left: 0; right: 120px; top: 660px; display: flex; flex-direction: column; align-items: center; gap: 16px; }
.hint { margin: 0; padding: 14px 40px 14px 20px; font-size: 40px; line-height: 1.35; font-weight: 800; color: #fff8e7; max-width: 1640px; display: flex; align-items: center; gap: 22px;
  background: linear-gradient(90deg, rgba(10, 20, 40, .92), rgba(10, 20, 40, .75)); border-left: 6px solid #d4af37; border-radius: 12px; box-shadow: 0 16px 40px rgba(0, 0, 0, .5);
  animation: hintIn .55s cubic-bezier(.2, 1, .3, 1) both; }
.hint b { flex: none; font-size: 30px; padding: 6px 16px; border-radius: 8px; background: #d4af37; color: #1d1405; letter-spacing: .1em; }
.hint.extra { border-left-color: #f6e27a; }
@keyframes hintIn { from { opacity: 0; transform: translateX(-120px); clip-path: inset(0 100% 0 0); } to { opacity: 1; transform: none; clip-path: inset(0 0 0 0); } }
.banner { bottom: 70px; }
.banner.score { display: flex; align-items: baseline; gap: 26px; animation: scoreIn .6s cubic-bezier(.2, 1.5, .4, 1) both; }
.banner.score small { font-size: 40px; color: #fde68a; font-weight: 800; }
@keyframes scoreIn { from { transform: translateX(-50%) scale(.3); opacity: 0; } to { transform: translateX(-50%) scale(1); opacity: 1; } }
.chip.pts { color: #1d1405; background: linear-gradient(180deg, #fff3b8, #d4af37); }
.judge { position: absolute; left: 50%; top: 420px; transform: translateX(-50%); font-size: 150px; font-weight: 900; animation: judge 1.6s ease-out forwards; pointer-events: none; text-shadow: 0 8px 30px rgba(0, 0, 0, .7); }
.judge { display: flex; align-items: center; gap: 30px; white-space: nowrap; }
.judge .mark { display: grid; place-items: center; width: 170px; height: 170px; border-radius: 50%; font-size: 110px; border: 8px solid currentColor; }
.judge.correct { color: #86efac; }
.judge.wrong { color: #fca5a5; animation: judge 1.6s ease-out forwards, shake .4s .25s ease-in-out; }
@keyframes shake { 25% { margin-left: -24px; } 75% { margin-left: 24px; } }
@keyframes judge { 0% { opacity: 0; transform: translateX(-50%) scale(.4); } 20% { opacity: 1; transform: translateX(-50%) scale(1.1); } 70% { opacity: 1; } 100% { opacity: 0; transform: translateX(-50%) scale(1); } }
.idle { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.idle .big { font-size: 92px; font-weight: 900; margin: 0; }
.idle p { font-size: 50px; color: #fff8e7; font-weight: 700; }
</style>
