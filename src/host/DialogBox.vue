<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { closeDialog, dialogState } from './dialog'

const checked = ref<boolean[]>([])
const value = ref('')
const choice = ref('')
const typed = ref('')
const inputEl = ref<HTMLInputElement | HTMLTextAreaElement | null>(null)

watch(
  () => dialogState.open,
  async (open) => {
    if (!open) return
    const o = dialogState.opts!
    checked.value = (o.checks ?? []).map(() => false)
    value.value = o.input?.value ?? ''
    choice.value = ''
    typed.value = ''
    await nextTick()
    inputEl.value?.focus()
  },
)
const o = computed(() => dialogState.opts)
const canOk = computed(() => {
  if (!o.value) return false
  if (checked.value.some((c) => !c)) return false
  if (o.value.choices && !choice.value) return false
  if (o.value.requireText && typed.value.trim() !== o.value.requireText) return false
  return true
})
function ok() {
  if (canOk.value) closeDialog({ ok: true, value: value.value, choice: choice.value })
}
function cancel() {
  closeDialog({ ok: false, value: '', choice: '' })
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') cancel()
  if (e.key === 'Enter' && !(e.target as HTMLElement).matches('textarea')) ok()
}
</script>

<template>
  <div v-if="dialogState.open && o" class="dlg-mask" @keydown="onKey">
    <div :class="['dlg', { danger: o.danger }]" role="dialog" aria-modal="true">
      <h3>{{ o.title }}</h3>
      <p v-if="o.message" class="msg">{{ o.message }}</p>
      <label v-if="o.input" class="field">
        <span>{{ o.input.label }}</span>
        <textarea v-if="o.input.multiline" ref="inputEl" v-model="value" rows="6" :placeholder="o.input.placeholder" />
        <input v-else ref="inputEl" v-model="value" :placeholder="o.input.placeholder" />
      </label>
      <div v-if="o.choices" class="choices">
        <label v-for="c in o.choices" :key="c.value"><input v-model="choice" type="radio" :value="c.value" /> {{ c.label }}</label>
      </div>
      <label v-for="(c, i) in o.checks ?? []" :key="i" class="check"><input v-model="checked[i]" type="checkbox" /> {{ c }}</label>
      <label v-if="o.requireText" class="field">
        <span>請輸入「{{ o.requireText }}」以確認</span>
        <input v-model="typed" />
      </label>
      <div class="btns">
        <button @click="cancel">取消</button>
        <button :class="o.danger ? 'bad' : 'primary'" :disabled="!canOk" @click="ok">{{ o.confirmText ?? '確認' }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dlg-mask { position: fixed; inset: 0; background: #000a; display: grid; place-items: center; z-index: 80; }
.dlg { width: 520px; background: #111c33; border: 1px solid #334155; border-radius: 14px; padding: 20px 22px; display: flex; flex-direction: column; gap: 12px; }
.dlg.danger { border-color: #dc2626; }
h3 { margin: 0; font-size: 20px; }
.msg { margin: 0; color: #cbd5e1; white-space: pre-line; line-height: 1.6; }
.field { display: flex; flex-direction: column; gap: 6px; }
.field span { color: #94a3b8; font-size: 13px; }
.check, .choices label { display: flex; gap: 8px; align-items: center; color: #fde68a; }
.choices { display: flex; flex-direction: column; gap: 6px; }
.btns { display: flex; justify-content: flex-end; gap: 10px; margin-top: 4px; }
.btns button { min-width: 110px; padding: 10px 16px; font-size: 16px; }
</style>
