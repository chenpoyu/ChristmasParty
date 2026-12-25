<script setup lang="ts">
import { computed, watch } from 'vue'
import type { PublicState } from '@/core/publicView'
import Backdrop from '@/shared/Backdrop.vue'
import { usePresenter } from '../ctx'
import { useJudgeFlash } from '../useJudgeFlash'
import Leaderboard from '../Leaderboard.vue'

/** S06 歡樂聖誕・知識搶答王：搶答。正解在揭曉後才進入公開快照。 */
const props = defineProps<{ pub: PublicState }>()
const { fx, booting } = usePresenter()
const q = computed(() => props.pub.qa.quiz)
const revealed = computed(() => q.value?.phase === 'revealed')
watch(revealed, (r, o) => {
  if (r && !o && !booting.value) fx.value?.sparkle(960, 700, 60, 500)
})
// 答對得分：沿用原本的彩帶與煙火
watch(
  () => (q.value?.scorer && q.value.kind === 'main' ? `${q.value.id}:${q.value.scorer.name}` : q.value?.winnerLabel),
  (w, o) => {
    if (w && w !== o && !booting.value) {
      fx.value?.confetti(960, 1080, 150, 0.9)
      fx.value?.firework(420, 240)
      window.setTimeout(() => fx.value?.firework(1500, 220, '#ffd0d6'), 400)
    }
  },
)
function optClass(key: string) {
  const v = q.value!
  return {
    locked: v.lockedKey === key && !revealed.value,
    wrong: v.wrongKeys?.includes(key),
    dim: revealed.value && v.correctKey !== key && !v.wrongKeys?.includes(key),
    correct: revealed.value && v.correctKey === key,
  }
}
function optTag(key: string) {
  const c = optClass(key)
  return c.correct ? '✔ 正解' : c.wrong ? '✗ 答錯' : c.locked ? `鎖定${q.value?.lockedName ? `｜${q.value.lockedName}` : ''}` : ''
}
// 正誤回饋：可取消的短暫顯示，避免上一輪「答錯，換人搶！」殘留到揭曉或下一題
const flash = useJudgeFlash(q, booting)
const DIFF = { low: '低', mid: '中', high: '高' } as const
const board = computed(() => props.pub.board?.quiz ?? null)
/** 長題目自動縮小字級，不與選項重疊 */
const promptSize = computed(() => {
  const n = [...(q.value?.prompt ?? '')].length
  return n <= 26 ? 'l' : n <= 44 ? 'm' : 's'
})
const longOpts = computed(() => (q.value?.options ?? []).some((o) => [...o.text].length > 9))
</script>

<template>
  <div class="scene">
    <Backdrop scene-key="bg.S06" variant="studio" scrim="center" />
    <div class="layer ui">
      <header class="scene-head">
        <h1 class="gold shimmer">歡樂聖誕・知識搶答王</h1>
        <span v-if="q?.isWarmup" class="chip">暖身題</span>
        <span v-else-if="q?.kind === 'tiebreak'" class="chip tb">同分決勝・不計主賽積分</span>
        <span v-else-if="q?.isMakeup" class="chip">加碼題</span>
        <span v-if="q && !q.isWarmup && q.difficulty" class="chip pts">{{ DIFF[q.difficulty] }}{{ q.kind === 'tiebreak' ? '難度' : `・${q.points} 分` }}</span>
        <span v-if="q?.order" class="chip">第 {{ q.order.n }} / {{ q.order.total }} 題</span>
      </header>
      <template v-if="q">
        <div :key="'p' + q.id" :class="['prompt', 'sz-' + promptSize, { instant: booting }]">
          <span class="cat">{{ q.category }}</span>
          <p>{{ q.prompt }}</p>
        </div>
        <div v-if="q.options" :key="'o' + q.id" :class="['opts', { two: q.options.length === 2, long: longOpts, instant: booting }]">
          <div v-for="(o, i) in q.options" :key="o.key" :class="['opt', optClass(o.key)]" :style="{ animationDelay: `${0.35 + i * 0.12}s` }">
            <b v-if="q.type === 'choice'">{{ o.key }}</b><span>{{ o.text }}</span>
            <em v-if="optTag(o.key)" class="tag">{{ optTag(o.key) }}</em>
          </div>
        </div>
        <div v-else class="open shadow-text">請直接口頭回答</div>
        <p v-if="revealed && q.explanation" class="explain glass">{{ q.explanation }}</p>
        <div v-if="q.scorer && q.kind === 'main'" :key="'s' + q.id" class="banner win score">{{ q.scorer.name }}　+{{ q.scorer.points }} 分<small>累計 {{ q.scorer.total }} 分</small></div>
        <div v-else-if="q.scorer && q.kind === 'tiebreak'" :key="'t' + q.id" class="banner win score" data-testid="tiebreak-banner">{{ q.scorer.name }}　取得得獎名額<small>同分決勝</small></div>
        <div v-else-if="q.winnerLabel" class="banner win">加碼：恭喜 {{ q.winnerLabel }}！</div>
        <div v-if="flash" :key="flash.key" :class="['judge', flash.kind]" data-testid="judge-flash"><span class="mark">{{ flash.kind === 'correct' ? '✔' : '✗' }}</span>{{ flash.name ? `${flash.name} ` : '' }}{{ flash.kind === 'correct' ? '答對了！' : '答錯，換人搶！' }}</div>
      </template>
      <Leaderboard v-if="board" :b="board" />
      <div v-if="!q && !board" class="idle"><p class="gold big">準備好搶答了嗎？</p><p class="shadow-text">舉手最快的人先回答</p></div>
    </div>
  </div>
</template>

<style scoped>
.prompt { position: absolute; left: 160px; right: 300px; top: 190px; padding: 34px 60px; border-radius: 26px;
  background: linear-gradient(180deg, rgba(10, 18, 40, .9), rgba(6, 12, 28, .9)); border: 2px solid rgba(212, 175, 55, .55); box-shadow: 0 24px 60px rgba(0, 0, 0, .55);
  animation: promptIn .55s cubic-bezier(.2, 1, .3, 1) both; }
@keyframes promptIn { from { opacity: 0; clip-path: inset(0 50% 0 50%); } to { opacity: 1; clip-path: inset(0 0 0 0); } }
.instant, .instant .opt { animation: none !important; }
.prompt .cat { font-size: 30px; color: #fde68a; font-weight: 800; }
.prompt p { margin: 8px 0 0; font-size: 64px; font-weight: 900; line-height: 1.35; color: #fff8e7; }
.prompt.sz-m p { font-size: 54px; }
.prompt.sz-s p { font-size: 46px; line-height: 1.32; }
.opts.long .opt { font-size: 46px; }
.banner.score { display: flex; align-items: baseline; gap: 26px; }
.banner.score small { font-size: 40px; color: #fde68a; font-weight: 800; }
.chip.pts { color: #1d1405; background: linear-gradient(180deg, #fff3b8, #d4af37); }
.opts { position: absolute; left: 160px; right: 160px; top: 520px; display: grid; grid-template-columns: 1fr 1fr; gap: 28px; }
.opts.two .opt { justify-content: center; }
.opt { position: relative; animation: optIn .5s cubic-bezier(.2, 1.2, .4, 1) both; display: flex; align-items: center; gap: 26px; padding: 26px 36px; border-radius: 24px; background: linear-gradient(180deg, rgba(20, 40, 76, .92), rgba(8, 16, 36, .92)); border: 3px solid rgba(212, 175, 55, .5); font-size: 54px; font-weight: 800; color: #fff8e7; transition: all .4s; box-shadow: 0 16px 40px rgba(0, 0, 0, .5); }
.opt b { display: grid; place-items: center; width: 84px; height: 84px; border-radius: 50%; background: linear-gradient(180deg, #fff3b8, #d4af37); color: #1d1405; font-family: var(--font-en); font-size: 52px; flex: none; }
@keyframes optIn { from { opacity: 0; transform: translateY(40px) scale(.9); } to { opacity: 1; transform: none; } }
.opt .tag { position: absolute; right: 22px; top: -22px; font-style: normal; font-size: 28px; font-weight: 900; padding: 4px 16px; border-radius: 10px; letter-spacing: .08em; background: #fff3b8; color: #1d1405; box-shadow: 0 6px 16px rgba(0, 0, 0, .5); }
/* 鎖定：金框跑馬燈＋放大 */
.opt.locked { border-color: transparent; background: linear-gradient(180deg, #6a5212, #3a2c06) padding-box, conic-gradient(from var(--kw-chase, 0deg), #fff3b8, #d4af37 25%, #6e5212 50%, #d4af37 75%, #fff3b8) border-box;
  border-width: 5px; transform: scale(1.04); box-shadow: 0 0 46px rgba(246, 226, 122, .55); animation: chase 1.6s linear infinite; }
@property --kw-chase { syntax: '<angle>'; inherits: false; initial-value: 0deg; }
@keyframes chase { to { --kw-chase: 360deg; } }
.opt.wrong { background: linear-gradient(180deg, #5a1424, #33070f); border-color: #fca5a5; opacity: .75; animation: shake .45s ease-in-out; }
.opt.wrong span { text-decoration: line-through; text-decoration-thickness: 4px; }
.opt.wrong .tag { background: #fca5a5; color: #3a0810; }
.opt.dim { opacity: .3; }
.opt.correct { background: linear-gradient(180deg, #1f8a55, #0b4a2b); border-color: #f6e27a; border-width: 5px; transform: scale(1.06); box-shadow: 0 0 0 4px rgba(134, 239, 172, .45), 0 0 70px rgba(134, 239, 172, .55); animation: pop .6s cubic-bezier(.2, 1.6, .4, 1); }
.opt.correct .tag { background: #86efac; color: #052e16; }
@keyframes shake { 20% { translate: -18px 0; } 40% { translate: 16px 0; } 60% { translate: -10px 0; } 80% { translate: 6px 0; } }
@keyframes pop { from { transform: scale(.92); } to { transform: scale(1.06); } }
.open { position: absolute; left: 0; right: 0; top: 560px; text-align: center; font-size: 60px; font-weight: 800; color: #fde68a; }
.explain { position: absolute; left: 160px; right: 160px; bottom: 170px; padding: 18px 40px; font-size: 40px; font-weight: 700; color: #fff8e7; margin: 0; }
.banner { bottom: 50px; }
.judge { position: absolute; left: 50%; top: 430px; z-index: 6; transform: translateX(-50%); font-size: 140px; font-weight: 900; animation: judge 1.6s ease-out forwards; pointer-events: none; white-space: nowrap; text-shadow: 0 8px 30px rgba(0, 0, 0, .8); }
.judge { display: flex; align-items: center; gap: 30px; padding: 20px 80px; border-radius: 30px; background: rgba(0, 0, 0, .72); }
.judge .mark { display: grid; place-items: center; width: 150px; height: 150px; border-radius: 50%; font-size: 96px; border: 8px solid currentColor; }
.judge.correct { color: #86efac; box-shadow: 0 0 0 4px rgba(134, 239, 172, .6); }
.judge.wrong { color: #fca5a5; box-shadow: 0 0 0 4px rgba(252, 165, 165, .6); }
.win { animation: bannerIn .6s cubic-bezier(.2, 1.5, .4, 1) both; }
@keyframes bannerIn { from { transform: translateX(-50%) scale(.3); opacity: 0; } to { transform: translateX(-50%) scale(1); opacity: 1; } }
@keyframes judge { 0% { opacity: 0; transform: translateX(-50%) scale(.4); } 20% { opacity: 1; transform: translateX(-50%) scale(1.1); } 70% { opacity: 1; } 100% { opacity: 0; transform: translateX(-50%) scale(1); } }
.idle { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.idle .big { font-size: 96px; font-weight: 900; margin: 0; }
.idle p { font-size: 50px; color: #fff8e7; font-weight: 700; }
</style>
