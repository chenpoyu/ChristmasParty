<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useHost } from '../store'
import { ask } from '../dialog'
import TimerControls from './TimerControls.vue'
import RosterPanel from './RosterPanel.vue'
import { isSelectable } from '@/core/data'
import {
  activeAwards,
  activeRoster,
  contestQuota,
  participantName,
  planSettlement,
  questionAttempts,
  questionScorer,
  ranking,
  settlementWinners,
  tiebreakEligible,
  tiebreakRemaining,
} from '@/core/state'
import type { GameKey, QuizQuestion, ZhuyinQuestion } from '@/core/types'

/**
 * S05／S06 積分競賽主持面板。
 * 流程：選題 → 倒數 → 選擇舉手的同仁 → 答對（自動加分）／答錯（換人）→ 揭曉 → 下一題。
 * 主賽不發紅袋；每關結束按「結算」→（同分決勝）→ 確認發獎。
 */
const props = defineProps<{ game: GameKey }>()
const host = useHost()
const s = computed(() => host.state)
const data = computed(() => host.engine!.data)
const qa = computed(() => s.value.qa[props.game])
const contest = computed(() => s.value.contest[props.game])
const bank = computed(() => data.value.bank)
type Q = ZhuyinQuestion | QuizQuestion
const list = computed<Q[]>(() => (props.game === 'zhuyin' ? bank.value.zhuyin : bank.value.quiz))
const byId = (id: string) => list.value.find((q) => q.id === id)!
const warmups = computed(() => list.value.filter((q) => q.role === 'warmup'))
const plan = computed(() => contest.value.plan.map(byId).filter(Boolean))
const spare = computed(() => list.value.filter((q) => q.role !== 'warmup' && !contest.value.plan.includes(q.id)))
const cur = computed(() => (qa.value.currentId ? byId(qa.value.currentId) : null))
const curZ = computed(() => (props.game === 'zhuyin' ? (cur.value as ZhuyinQuestion | null) : null))
const curQ = computed(() => (props.game === 'quiz' ? (cur.value as QuizQuestion | null) : null))
const quota = computed(() => contestQuota(data.value, props.game))
const rows = computed(() => ranking(s.value, props.game))
const roster = computed(() => activeRoster(s.value))
const settlement = computed(() => contest.value.settlements.find((x) => x.status === 'pending' || x.status === 'confirmed'))
const pendingSt = computed(() => (settlement.value?.status === 'pending' ? settlement.value : null))
const tb = computed(() => pendingSt.value?.tiebreak ?? null)
const isTiebreakQ = computed(() => !!(cur.value && tb.value?.questionIds.includes(cur.value.id)))
/** 決勝題在發獎後仍顯示為決勝（不計主賽積分） */
const wasTiebreakQ = computed(() => !!(cur.value && settlement.value?.tiebreak?.questionIds.includes(cur.value.id)))
const kind = computed(() => (!cur.value ? null : cur.value.role === 'warmup' ? 'warmup' : wasTiebreakQ.value ? 'tiebreak' : s.value.makeup.enabled ? 'makeup' : 'main'))
const DIFF = { low: '低', mid: '中', high: '高' } as const
const GAME_NAME = computed(() => (props.game === 'zhuyin' ? '注音積分戰' : '知識搶答王'))

// ---- 本題作答狀態 ----
const attempts = computed(() => (cur.value ? questionAttempts(s.value, props.game, cur.value.id) : []))
const scorer = computed(() => (cur.value ? questionScorer(s.value, props.game, cur.value.id) : undefined))
const wrongIds = computed(() => new Set(attempts.value.filter((a) => a.result === 'wrong').map((a) => a.participantId)))
const eligibleIds = computed(() => (isTiebreakQ.value && tb.value ? new Set(tiebreakEligible(tb.value)) : null))
const picked = ref<string | null>(null)
watch(() => qa.value.showSeq, () => (picked.value = null))
watch(attempts, () => {
  if (picked.value && (wrongIds.value.has(picked.value) || scorer.value)) picked.value = null
})
function canPick(pid: string) {
  if (scorer.value || wrongIds.value.has(pid)) return false
  if (eligibleIds.value && !eligibleIds.value.has(pid)) return false
  return true
}

const optionKeys = computed(() => {
  const q = curQ.value
  if (!q || q.type === 'open') return []
  return q.type === 'boolean' ? [{ key: 'T', text: '是' }, { key: 'F', text: '非' }] : q.options ?? []
})
const correctKey = computed(() => (curQ.value?.type === 'boolean' ? (curQ.value.correct ? 'T' : 'F') : curQ.value?.correctKey))

function status(id: string) {
  const h = qa.value.history[id]
  const sc = questionScorer(s.value, props.game, id)
  if (sc) return `✔ ${participantName(s.value, sc.participantId)}`
  return h === 'skipped' ? '跳過' : h === 'shown' ? '出過' : h === 'awarded' ? '已發' : ''
}
function select(id: string) {
  if (pendingSt.value && byId(id).role !== 'warmup') return pickTiebreak(id)
  host.run({ type: 'QA_SELECT', game: props.game, questionId: id })
}
const nextId = computed(() => contest.value.plan.find((id) => !qa.value.history[id]))
const doneCount = computed(() => contest.value.plan.filter((id) => qa.value.history[id] && (id !== qa.value.currentId || qa.value.phase === 'revealed' || qa.value.history[id] !== 'shown')).length)

function lock(key: string) {
  host.run({ type: 'QA_LOCK', game: props.game, key: qa.value.lockedKey === key ? null : key, participantId: picked.value })
}
function judge(correct: boolean) {
  const pid = picked.value
  const name = pid ? participantName(s.value, pid) : ''
  const ok = host.run(
    { type: 'QA_JUDGE', game: props.game, correct, participantId: pid },
    pid ? (correct ? `${name} 答對${kind.value === 'main' ? ` +${cur.value!.points} 分` : ''}` : `${name} 答錯，其他人可繼續搶`) : undefined,
  )
  if (ok) picked.value = null
}
async function skip() {
  const r = await ask({ title: `跳過 ${cur.value!.id}？`, message: '此題不計分。可直接揭曉答案或改用備用題。' })
  if (r.ok) host.run({ type: 'QA_SKIP', game: props.game })
}
async function voidAttempt(a: { attemptId: string; participantId: string; questionId: string; result: string }) {
  const r = await ask({
    title: `更正：${participantName(s.value, a.participantId)}／${a.questionId}（${a.result === 'correct' ? '答對' : '答錯'}）`,
    message: '原紀錄保留並標示為「已更正」，排行榜即時重算。',
    input: { label: '更正原因', placeholder: '例如：誤點同仁' },
    danger: true,
  })
  if (r.ok && r.value.trim()) host.run({ type: 'ATTEMPT_VOID', attemptId: a.attemptId, reason: r.value }, '已更正，排行榜已重算')
}
const recent = computed(() =>
  s.value.attempts
    .filter((a) => a.game === props.game)
    .slice(-8)
    .reverse(),
)

// ---- 出題順序 ----
function movePlan(id: string, d: -1 | 1) {
  const p = contest.value.plan.slice()
  const i = p.indexOf(id)
  const j = i + d
  if (j < 0 || j >= p.length) return
  ;[p[i], p[j]] = [p[j], p[i]]
  host.run({ type: 'CONTEST_PLAN', game: props.game, plan: p })
}
function dropPlan(id: string) {
  host.run({ type: 'CONTEST_PLAN', game: props.game, plan: contest.value.plan.filter((x) => x !== id) })
}
function addPlan(id: string) {
  host.run({ type: 'CONTEST_PLAN', game: props.game, plan: [...contest.value.plan, id] })
}
const editPlan = ref(false)

// ---- 排行榜與結算 ----
const board = computed(() => contest.value.board)
const suggestBoard = computed(() => doneCount.value > 0 && doneCount.value % 3 === 0 && !board.value.visible)
const preview = computed(() => planSettlement(rows.value, quota.value))
async function settle() {
  const p = preview.value
  const names = (ids: string[]) => ids.map((id) => participantName(s.value, id)).join('、') || '（無）'
  const r = await ask({
    title: `結算${GAME_NAME.value}`,
    message:
      `名額 ${quota.value} 份紅袋，依有效積分由高到低。\n直接得獎：${names(p.secured)}` +
      (p.tie ? `\n同分跨越名額分界：${names(p.tie.candidates)} 爭 ${p.tie.slots} 個名額（需決勝）` : '') +
      `\n結算後停止主賽計分；確認名次並按「確認發獎」才會寫入獎品 ledger。`,
  })
  if (r.ok) host.run({ type: 'CONTEST_SETTLE', game: props.game }, '已結算，請確認名次')
}
async function reopen() {
  const r = await ask({ title: '取消結算並恢復計分？', message: '結算與決勝紀錄保留在紀錄檔中，主賽可繼續出題與更正。', danger: true })
  if (r.ok) host.run({ type: 'CONTEST_REOPEN', game: props.game })
}
const tieSpare = computed(() => spare.value.filter((q) => !qa.value.history[q.id]))
function pickTiebreak(id: string) {
  host.run({ type: 'TIEBREAK_QUESTION', game: props.game, questionId: id })
}
async function tieLottery() {
  const t = tb.value!
  const r = await ask({
    title: '同分公平抽籤',
    message: `候選：${tiebreakEligible(t).map((id) => participantName(s.value, id)).join('、')}\n抽出 ${tiebreakRemaining(t)} 位。結果先保存再播放動畫；之後需確認抽籤，再按「確認發獎」。`,
    checks: ['候選名單與剩餘名額正確'],
  })
  if (r.ok) host.run({ type: 'TIEBREAK_LOTTERY', game: props.game }, '已抽籤，請在上方確認結果')
}
async function confirmAwards() {
  const st = pendingSt.value!
  const winners = settlementWinners(st)
  const r = await ask({
    title: `確認${GAME_NAME.value}發獎`,
    message: `將登記 ${winners.length} 份紅色福袋：\n${winners
      .map((id, i) => `${i + 1}. ${participantName(s.value, id)}（${st.ranking.find((x) => x.participantId === id)?.points ?? 0} 分）`)
      .join('\n')}${winners.length < quota.value ? `\n未發出的 ${quota.value - winners.length} 份保留給加碼補發。` : ''}`,
    checks: ['名次已在現場公布確認'],
    confirmText: '確認發獎',
  })
  if (r.ok) host.run({ type: 'CONTEST_CONFIRM', game: props.game, settlementId: st.settlementId }, '已登記紅袋')
}
const contestAwards = computed(() => activeAwards(s.value).filter((a) => a.refType === 'contest' && a.meta.game === props.game))
async function makeupAward() {
  const pid = picked.value
  if (!pid) return
  const r = await ask({ title: `加碼得主：${participantName(s.value, pid)}`, message: '登記一份加碼紅袋（全場仍不超過上限）。' })
  if (r.ok) host.run({ type: 'QA_AWARD', game: props.game, playerLabel: participantName(s.value, pid), participantId: pid }, '已登記加碼紅袋')
}
const makeupWinner = computed(() => activeAwards(s.value).find((a) => a.refType === 'question' && a.refId === qa.value.currentId))
</script>

<template>
  <div class="panel qa" :data-game="game">
    <div class="row head">
      <span class="pill">名額 {{ quota }} 份｜已完成 {{ doneCount }} / {{ contest.plan.length }} 題</span>
      <span :class="['pill', contest.status === 'open' ? 'good' : 'warn']">{{ contest.status === 'open' ? '計分中' : contest.status === 'settling' ? '結算中' : '已發獎' }}</span>
      <span v-if="s.makeup.enabled" class="pill warn">加碼模式：答對不計分，可登記加碼紅袋</span>
      <span class="hint">選題 → 倒數 → 點選舉手同仁 → 答對／答錯 → 揭曉 → 下一題</span>
    </div>

    <div class="cols">
      <!-- 左：題目 -->
      <div class="qlist">
        <h4>暖身（不計分）</h4>
        <button v-for="q in warmups" :key="q.id" :class="['q', { cur: q.id === qa.currentId }]" @click="select(q.id)">
          <b>{{ q.id }}</b><span class="t">{{ 'answer' in q ? `${q.code.join('')}　${q.answer}` : q.prompt }}</span><em>{{ status(q.id) }}</em>
        </button>
        <h4>正式題（依出題順序）<button class="mini" @click="editPlan = !editPlan">{{ editPlan ? '完成' : '調整' }}</button></h4>
        <div v-for="(q, i) in plan" :key="q.id" class="qrow">
          <button :class="['q', { cur: q.id === qa.currentId, next: q.id === nextId }]" :disabled="!isSelectable(q) || (!!pendingSt && q.role !== 'warmup')" @click="select(q.id)">
            <b>{{ i + 1 }}.</b><span class="t"><i :class="['d', q.difficulty]">{{ DIFF[q.difficulty] }}{{ q.points }}</i>{{ q.id }}　{{ 'answer' in q ? q.answer : q.prompt }}</span><em>{{ status(q.id) }}</em>
          </button>
          <span v-if="editPlan" class="ed">
            <button class="mini" @click="movePlan(q.id, -1)">↑</button><button class="mini" @click="movePlan(q.id, 1)">↓</button><button class="mini" @click="dropPlan(q.id)">移出</button>
          </span>
        </div>
        <h4>備用題（決勝／替換）</h4>
        <div v-for="q in spare" :key="q.id" class="qrow">
          <button :class="['q', { cur: q.id === qa.currentId }]" :disabled="!isSelectable(q)" @click="pendingSt ? pickTiebreak(q.id) : select(q.id)">
            <b>{{ q.id }}</b><span class="t"><i :class="['d', q.difficulty]">{{ DIFF[q.difficulty] }}{{ q.points }}</i>{{ 'answer' in q ? q.answer : q.prompt }}</span><em>{{ status(q.id) }}</em>
          </button>
          <span v-if="editPlan" class="ed"><button class="mini" @click="addPlan(q.id)">＋正式</button></span>
        </div>
      </div>

      <!-- 中：目前題目與計分 -->
      <div class="current">
        <template v-if="cur">
          <div class="card">
            <h3>
              {{ cur.id }}｜{{ cur.category }}｜{{ kind === 'warmup' ? '暖身不計分' : kind === 'tiebreak' ? `${DIFF[cur.difficulty]}難度` : `${DIFF[cur.difficulty]}難度 ${cur.points} 分` }}
              <span v-if="kind === 'tiebreak'" class="pill warn">同分決勝・不計主賽積分</span>
              <span v-if="kind === 'makeup'" class="pill warn">加碼</span>
            </h3>
            <template v-if="curZ">
              <div class="code">{{ curZ.code.join(' ') }}</div>
              <p>答案（僅主持人）：<b class="ans">{{ curZ.answer }}</b></p>
              <p class="hint">故事：{{ curZ.hint }}<br />追加：{{ curZ.extraHint || '—' }}</p>
            </template>
            <template v-if="curQ">
              <p class="prompt">{{ curQ.prompt }}</p>
              <p>正解（僅主持人）：<b class="ans">{{ correctKey }} {{ optionKeys.find((o) => o.key === correctKey)?.text }}</b></p>
            </template>
          </div>

          <TimerControls :presets="[15, 20, 30]" :label="cur.id" />

          <div v-if="curZ" class="row">
            <button :class="{ on: qa.hintLevel >= 1 }" @click="host.run({ type: 'QA_HINT', game, level: qa.hintLevel >= 1 ? 0 : 1 })">顯示故事提示</button>
            <button :class="{ on: qa.hintLevel >= 2 }" :disabled="!curZ.extraHint" @click="host.run({ type: 'QA_HINT', game, level: qa.hintLevel >= 2 ? 1 : 2 })">追加提示</button>
          </div>

          <div class="card who">
            <h3>搶到答題權的同仁<span v-if="eligibleIds" class="hint">（決勝只限同分者）</span></h3>
            <div class="people" data-testid="people">
              <button
                v-for="p in roster"
                :key="p.participantId"
                :class="['person', { on: picked === p.participantId, wrong: wrongIds.has(p.participantId), scorer: scorer?.participantId === p.participantId }]"
                :disabled="!canPick(p.participantId)"
                @click="picked = picked === p.participantId ? null : p.participantId"
              >{{ p.name }}<small v-if="wrongIds.has(p.participantId)">答錯</small></button>
              <span v-if="!roster.length" class="hint">名冊是空的：請先在下方新增同仁。</span>
            </div>
            <div v-if="optionKeys.length" class="row opts">
              <span class="hint">口答鎖定：</span>
              <button
                v-for="o in optionKeys"
                :key="o.key"
                :class="{ on: qa.lockedKey === o.key, bad: qa.wrongKeys.includes(o.key) }"
                :disabled="!!scorer"
                @click="lock(o.key)"
              >{{ o.key }}{{ o.key === correctKey ? ' ★' : '' }}</button>
            </div>
            <div class="row">
              <button class="good big" data-testid="judge-right" :disabled="!!scorer || (!picked && kind !== 'warmup' && kind !== 'makeup')" @click="judge(true)">
                ✔ 答對{{ picked ? `：${participantName(s, picked)}` : '' }}{{ kind === 'main' ? `（+${cur.points}）` : '' }}
              </button>
              <button class="bad big" data-testid="judge-wrong" :disabled="!!scorer || (!picked && kind !== 'warmup' && kind !== 'makeup')" @click="judge(false)">✗ 答錯（換人搶）</button>
            </div>
            <div v-if="scorer && kind === 'tiebreak'" class="okbox">決勝答對：{{ participantName(s, scorer.participantId) }} 取得得獎名額（不計主賽積分）</div>
            <div v-else-if="scorer" class="okbox">本題得分：{{ participantName(s, scorer.participantId) }}{{ scorer.points ? ` +${scorer.points} 分` : '' }}（每題最多一位）</div>
            <div v-if="kind === 'makeup'" class="row">
              <button v-if="!makeupWinner" class="primary" :disabled="!picked" @click="makeupAward">🎁 登記加碼紅袋</button>
              <div v-else class="okbox">加碼得主：{{ makeupWinner.playerLabel }}</div>
            </div>
          </div>

          <div class="row">
            <button class="primary big" :disabled="qa.phase === 'revealed'" @click="host.run({ type: 'QA_REVEAL', game })">揭曉答案</button>
            <button :disabled="!!scorer" @click="skip">跳過不計分</button>
            <button v-if="nextId && !pendingSt" class="primary" @click="select(nextId)">下一題：{{ nextId }} →</button>
            <button @click="host.run({ type: 'QA_CLEAR', game })">清除投影題目</button>
          </div>
        </template>
        <div v-else class="row">
          <p class="hint">從左側選題（建議先出暖身題示範）。</p>
          <button v-if="nextId && !pendingSt" class="primary big" @click="select(nextId)">出第 1 題：{{ nextId }}</button>
        </div>

        <!-- 結算 -->
        <div class="card settle">
          <h3>結算與發獎（{{ GAME_NAME }}・前 {{ quota }} 名）</h3>
          <template v-if="contest.status === 'open'">
            <p class="hint">預覽：直接得獎 {{ preview.secured.map((id) => participantName(s, id)).join('、') || '—' }}<template v-if="preview.tie">；同分 {{ preview.tie.candidates.map((id) => participantName(s, id)).join('、') }} 爭 {{ preview.tie.slots }} 名額</template></p>
            <button class="primary big" data-testid="settle" @click="settle">結算{{ GAME_NAME }}</button>
          </template>
          <template v-else-if="pendingSt">
            <div class="warnbox" data-testid="settle-pending"><b>待確認</b>：名次已凍結，<b>尚未寫入紅袋紀錄</b>。決勝完成並在現場公布後，按「確認發獎」。</div>
            <p>直接得獎：<b>{{ pendingSt.secured.map((id) => participantName(s, id)).join('、') || '—' }}</b></p>
            <template v-if="tb">
              <div :class="tiebreakRemaining(tb) > 0 ? 'warnbox' : 'okbox'">
                同分決勝：{{ tb.candidates.map((id) => participantName(s, id)).join('、') }} 爭 {{ tb.slots }} 名額
                <template v-if="tb.winners.length">｜已取得：{{ tb.winners.map((id) => participantName(s, id)).join('、') }}</template>
                <template v-if="tiebreakRemaining(tb) > 0">｜尚餘 {{ tiebreakRemaining(tb) }} 名額</template>
              </div>
              <div v-if="tiebreakRemaining(tb) > 0" class="row">
                <span class="hint">選未使用的備用題決勝：</span>
                <button v-for="q in tieSpare" :key="q.id" data-testid="tiebreak-q" @click="pickTiebreak(q.id)">{{ q.id }}（{{ DIFF[q.difficulty] }}）</button>
                <button class="primary" @click="tieLottery">時間不足：公平抽籤</button>
              </div>
            </template>
            <div class="row">
              <button class="primary big" data-testid="confirm-awards" :disabled="!!tb && tiebreakRemaining(tb) > 0" @click="confirmAwards">確認發獎（{{ settlementWinners(pendingSt).length }} 份）</button>
              <button @click="reopen">取消結算，恢復計分</button>
            </div>
          </template>
          <template v-else>
            <div class="okbox" data-testid="settle-done"><b>已發獎・已寫入紅袋紀錄（{{ contestAwards.length }} 份）</b>：{{ contestAwards.map((a) => `${a.playerLabel}（第 ${a.meta.rank} 名${a.meta.viaTiebreak ? '・決勝' : ''}）`).join('、') || '無得分者' }}</div>
          </template>
        </div>
      </div>

      <!-- 右：排行榜 -->
      <div class="side">
        <div class="card">
          <h3>{{ GAME_NAME }}排行榜</h3>
          <table class="list" data-testid="board">
            <tr><th>名次</th><th>同仁</th><th>積分</th></tr>
            <tr v-for="r in rows" :key="r.participantId" :class="{ zone: r.rank <= quota }">
              <td>{{ r.rank }}</td><td>{{ r.name }}</td><td>{{ r.points }}</td>
            </tr>
          </table>
          <p v-if="!rows.length" class="hint">尚無得分。</p>
          <div class="row" style="margin-top: 8px">
            <button :class="{ on: board.visible }" data-testid="board-toggle" @click="host.run({ type: 'BOARD_SHOW', game, visible: !board.visible })">{{ board.visible ? '關閉投影排行榜' : '投影顯示排行榜' }}</button>
          </div>
          <p v-if="suggestBoard" class="hint">已完成 {{ doneCount }} 題：可揭曉一次排行榜。</p>
        </div>
        <div class="card">
          <h3>最近判定（可更正）</h3>
          <div v-for="a in recent" :key="a.attemptId" :class="['att', { voided: a.voided }]">
            <span>{{ a.questionId }} {{ participantName(s, a.participantId) }} {{ a.result === 'correct' ? `✔${a.points ? ` +${a.points}` : ''}` : '✗' }}{{ a.kind === 'tiebreak' ? '（決勝）' : a.kind === 'warmup' ? '（暖身）' : '' }}</span>
            <button v-if="!a.voided" class="mini" @click="voidAttempt(a)">更正</button>
            <em v-else>已更正：{{ a.voidReason }}</em>
          </div>
          <p v-if="!recent.length" class="hint">尚無判定紀錄。</p>
        </div>
      </div>
    </div>
    <RosterPanel />
  </div>
</template>

<style scoped>
/*
 * Gate 3 響應式：以面板實際寬度（container query）決定排列，不縮小字體。
 * 寬（≥1000px）：題目｜操作｜排行榜 三欄；較窄：操作區占滿整列置頂，題目與排行榜移到下方並排；更窄：單欄。
 */
.qa { container-type: inline-size; }
.cols { display: grid; grid-template-columns: minmax(220px, 300px) minmax(0, 1fr) minmax(200px, 260px); grid-template-areas: 'list cur side'; gap: 12px; }
.qlist { grid-area: list; }
.current { grid-area: cur; }
.side { grid-area: side; }
@container (max-width: 999px) {
  .cols { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); grid-template-areas: 'cur cur' 'list side'; }
  .qlist { max-height: 460px; }
}
@container (max-width: 620px) {
  .cols { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'cur' 'side' 'list'; }
}
/* 主要按鈕不逐字換行：按鈕文字不斷行，按鈕列改為換列排列 */
.current .row { flex-wrap: wrap; }
.current button, .side button, .settle button { white-space: nowrap; }
.qlist { display: flex; flex-direction: column; gap: 4px; max-height: 760px; overflow: auto; padding-right: 4px; }
.qlist h4 { margin: 8px 0 2px; font-size: 12px; color: #94a3b8; display: flex; justify-content: space-between; align-items: center; }
.qrow { display: flex; gap: 4px; align-items: center; }
.qrow .q { flex: 1; min-width: 0; }
.ed { display: flex; gap: 2px; }
.q { display: grid; grid-template-columns: 30px 1fr auto; gap: 6px; text-align: left; align-items: center; padding: 6px 8px !important; font-size: 13px !important; }
.q.cur { border-color: #d4af37; background: #3b2f0b; }
.q.next:not(.cur) { border-color: #60a5fa; }
.q .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.q em { font-style: normal; font-size: 11px; color: #86efac; }
.d { font-style: normal; font-size: 11px; padding: 0 5px; margin-right: 5px; border-radius: 4px; background: #334155; }
.d.low { background: #14532d; } .d.mid { background: #1e3a8a; } .d.high { background: #7f1d1d; }
.mini { padding: 2px 8px !important; font-size: 12px !important; }
.current { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.code { font-size: 40px; letter-spacing: 8px; color: #fde68a; }
.ans { color: #fde68a; font-size: 20px; }
.prompt { font-size: 18px; margin: 4px 0; }
.who .people { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.person { font-size: 17px !important; font-weight: 800; min-width: 84px; padding: 10px 12px !important; display: flex; flex-direction: column; align-items: center; line-height: 1.1; }
.person small { font-size: 11px; color: #fca5a5; font-weight: 600; }
.person.on { background: #d4af37 !important; color: #1a1405 !important; border-color: #fde68a !important; }
.person.scorer { background: #166534 !important; border-color: #22c55e !important; opacity: 1 !important; }
.opts button { min-width: 54px; font-size: 18px; font-weight: 800; }
.side { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
tr.zone td { color: #fde68a; font-weight: 800; }
.att { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 13px; padding: 3px 0; border-bottom: 1px solid #1e2b47; }
.att.voided span { text-decoration: line-through; opacity: .55; }
.att em { font-size: 11px; color: #94a3b8; font-style: normal; }
.settle .row { margin-top: 6px; }
</style>
