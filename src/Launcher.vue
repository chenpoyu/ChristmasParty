<script setup lang="ts">
import { routeUrl } from './route'
import type { Mode } from './core/types'
const open = (view: 'host' | 'presenter', mode: Mode) => {
  const url = routeUrl(view, mode)
  if (view === 'presenter') window.open(url, `xmas26-presenter-${mode}`, 'popup=yes,width=1280,height=720')
  else location.href = url
}
</script>

<template>
  <main class="launch">
    <h1>歡樂聖誕・好禮滿載 2026</h1>
    <p class="sub">本機離線活動系統｜請用同一個 Chrome 開啟主持與投影兩個視窗</p>
    <section v-for="m in (['live', 'rehearsal'] as Mode[])" :key="m" :class="['card', m]">
      <h2>{{ m === 'live' ? '正式場（LIVE）' : '彩排（REHEARSAL，與正式場完全隔離）' }}</h2>
      <div class="row">
        <button @click="open('host', m)">開啟主持人控制台</button>
        <button @click="open('presenter', m)">開啟投影畫面視窗</button>
      </div>
    </section>
    <ol class="tips">
      <li>投影視窗拖到投影機螢幕，按 F11 全螢幕；首次在投影視窗點一下以啟用音效。</li>
      <li>只開一個主持人控制台。第二個會自動變成唯讀，需按「接管控制」才能操作。</li>
      <li>單螢幕備援：在主持人控制台按 H 切換全螢幕投影預覽。</li>
    </ol>
  </main>
</template>

<style scoped>
.launch { min-height: 100%; padding: 48px; background: radial-gradient(ellipse at top, #16244a, #050912 70%); }
h1 { font-size: 40px; margin: 0; color: var(--gold-hi); }
.sub { color: #b8c0d8; margin: 8px 0 32px; }
.card { border: 1px solid #2c3a5e; border-radius: 14px; padding: 20px 24px; margin-bottom: 18px; background: #0d1630cc; max-width: 760px; }
.card.live { border-color: #8a2b3b; }
.card.rehearsal { border-color: #b7791f; }
.card h2 { margin: 0 0 14px; font-size: 20px; }
.row { display: flex; gap: 14px; }
button { padding: 14px 22px; font-size: 18px; border-radius: 10px; border: 0; background: #d4af37; color: #1b1405; font-weight: 700; cursor: pointer; }
button + button { background: #2b3a63; color: #fff; }
.tips { color: #cfd6ea; line-height: 1.9; max-width: 760px; }
</style>
