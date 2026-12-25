<script setup lang="ts">
import { computed, ref } from 'vue'
import { useHost } from '../store'
import { ask } from '../dialog'
import { activeAwards } from '@/core/state'
import type { FinalePhase } from '@/core/types'

const host = useHost()
const s = computed(() => host.state)
const reds = computed(() => activeAwards(s.value))
const pick = ref('')
const steps: { phase: FinalePhase; label: string; line: string }[] = [
  { phase: 'intro', label: '1 揭曉開場', line: '「謝謝大家！現在請大家準備好綠色福袋，我們一起倒數！」' },
  { phase: 'greenCountdown', label: '2 綠袋 3-2-1', line: '（全員倒數）' },
  { phase: 'greenOpen', label: '3 綠袋打開', line: '大家拆綠袋。' },
  { phase: 'redCountdown', label: '4 紅袋 3-2-1', line: '「拿到紅色福袋的朋友注意啦，讓我們看看今天的驚喜！」' },
  { phase: 'redOpen', label: '5 紅袋打開', line: '紅袋得主拆袋。' },
  { phase: 'grandWait', label: '6 誰拿到千元？', line: '確認現場千元禮券實際持有者，再於下方登記。' },
]
const grandAward = computed(() => reds.value.find((a) => a.awardId === s.value.grand.awardId) ?? null)

async function confirmGrand() {
  const a = reds.value.find((x) => x.awardId === pick.value)
  if (!a) return
  const r = await ask({
    title: '確認千元大獎得主',
    message: `紅袋得主：${a.playerLabel}（${a.bucket}／${a.refId}）`,
    input: { label: '投影顯示名稱', value: a.playerLabel },
    checks: ['我已親眼確認此人手上的禮券為千元'],
    confirmText: '確認得主',
  })
  if (r.ok) host.run({ type: 'GRAND_CONFIRM', awardId: a.awardId, displayName: r.value }, '已確認千元得主')
}
async function clearGrand() {
  const r = await ask({ title: '清除千元大獎登記？', danger: true, checks: ['登記錯誤，需要重新確認'] })
  if (r.ok) host.run({ type: 'GRAND_CLEAR' })
}
</script>

<template>
  <div class="panel">
    <div class="steps">
      <button v-for="st in steps" :key="st.phase" :class="['big', { primary: s.finale.phase === st.phase }]" @click="host.run({ type: 'FINALE_PHASE', phase: st.phase })">{{ st.label }}</button>
    </div>
    <div class="okbox">台詞：{{ steps.find((x) => x.phase === s.finale.phase)?.line ?? '千元大獎慶祝中。' }}</div>

    <div class="card">
      <h3>千元大獎（包含於 10 份紅袋之一）</h3>
      <template v-if="!s.grand.awardId">
        <p class="hint">只能從「已發出的紅袋」中選擇真正持有千元禮券的人。若沒有人抽到（千元袋未發出），請按「本場不揭曉」。</p>
        <div class="row">
          <select v-model="pick" style="flex: 1">
            <option value="" disabled>選擇紅袋得主…</option>
            <option v-for="a in reds" :key="a.awardId" :value="a.awardId">{{ a.playerLabel }}（{{ a.bucket === 'MAKEUP' ? '加碼' : a.bucket }}／{{ a.refId }}）</option>
          </select>
          <button class="primary" :disabled="!pick" @click="confirmGrand">確認得主…</button>
        </div>
        <button :class="{ on: s.grand.skipped }" @click="host.run({ type: 'GRAND_SKIP', skipped: !s.grand.skipped })">{{ s.grand.skipped ? '已設定：本場不揭曉（按此取消）' : '本場不揭曉千元大獎' }}</button>
      </template>
      <template v-else>
        <div class="okbox">已確認：<b>{{ s.grand.displayName }}</b>（紅袋 {{ grandAward?.bucket }}／{{ grandAward?.refId }}）</div>
        <div class="row">
          <button class="primary big" @click="host.run({ type: 'GRAND_CELEBRATE' })">🏆 {{ s.finale.phase === 'grandCelebration' ? '重播大獎慶祝' : '播放千元大獎慶祝' }}</button>
          <button @click="clearGrand">清除登記…</button>
        </div>
        <p class="hint">重播只影響畫面，不會新增獎項。台詞：「恭喜 {{ s.grand.displayName }}，也恭喜所有今天拿到聖誕好禮的夥伴！」</p>
      </template>
    </div>
    <button class="primary" @click="host.run({ type: 'SCENE_GOTO', scene: 'S09' })">前往閉幕合照 →</button>
  </div>
</template>
<style scoped>
.steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.steps button { font-size: 16px !important; }
</style>
