// 開發用：自動操作 Host，擷取投影畫面連續影格（檢視動畫節奏用，不屬於正式測試）
// node tools/capture/frames.mjs <baseUrl> <outDir> <scene> [seconds] [step]
import { chromium } from '@playwright/test'
import fs from 'node:fs'
const [base = 'http://127.0.0.1:5180/', out = 'frames', scene = 'S02', secs = '20', step = '1'] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] })
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
const p0 = await ctx.newPage(); await p0.goto(base + '#/'); await p0.evaluate(() => localStorage.clear()); await p0.close()
const host = await ctx.newPage(); await host.goto(base + '#/host?mode=rehearsal'); await host.locator('.host').waitFor()
const pres = await ctx.newPage(); await pres.goto(base + '#/presenter?mode=rehearsal'); await pres.getByTestId('stage').waitFor()
await host.locator('.rail button', { hasText: scene }).click()
await pres.waitForTimeout(1200)
if (scene === 'S02') await host.keyboard.press('Space')
if (scene === 'S04') {
  // 抽 6 球（含快速模式 2 球）後抽第 7 球並擷取飛行過程
  for (let i = 0; i < 6; i++) { await host.keyboard.press('Space'); await host.waitForTimeout(3600) }
  await host.keyboard.press('Space')
}
const t0 = Date.now()
for (let t = 0; t <= Number(secs); t += Number(step)) {
  const wait = t * 1000 - (Date.now() - t0)
  if (wait > 0) await pres.waitForTimeout(wait)
  await pres.screenshot({ path: `${out}/f${String(t * 10).padStart(4, '0')}.png` })
}
await browser.close()
