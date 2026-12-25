// Gate 2 長時間運行測試（不屬於 CI 套件）：
//   node tools/longrun/longrun.mjs <baseUrl> <minutes> <outDir>
// 以 Host＋Presenter 兩個分頁重複跑完整活動流程（含重設彩排），每 60 秒取樣：
//   JS heap、DOM 節點、事件監聽器（CDP Performance.getMetrics）、rAF FPS、粒子數、音訊節點、錯誤數。
// 外部網路請求全部攔截並計數（離線驗證）。
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const [base = 'http://127.0.0.1:8428/', minutesArg = '90', out = 'docs/gate2/test-results/longrun'] = process.argv.slice(2)
const MINUTES = Number(minutesArg)
fs.mkdirSync(out, { recursive: true })
const samplesFile = path.join(out, 'samples.jsonl')
fs.writeFileSync(samplesFile, '')
const log = (m) => {
  const line = `[${new Date().toISOString()}] ${m}`
  console.log(line)
  fs.appendFileSync(path.join(out, 'run.log'), line + '\n')
}

const browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] })
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true })
const origin = new URL(base).origin
const external = []
await ctx.route('**/*', (r) => {
  const u = r.request().url()
  if (u.startsWith(origin) || u.startsWith('data:') || u.startsWith('blob:')) return r.continue()
  external.push(u)
  return r.abort()
})
const errors = []
function watch(p, name) {
  p.on('pageerror', (e) => errors.push({ t: Date.now(), page: name, kind: 'pageerror', msg: e.message }))
  p.on('console', (m) => m.type() === 'error' && errors.push({ t: Date.now(), page: name, kind: 'console', msg: m.text() }))
  p.on('response', (r) => r.status() >= 400 && errors.push({ t: Date.now(), page: name, kind: 'http', msg: `${r.status()} ${r.url()}` }))
}

const boot = await ctx.newPage()
await boot.goto(base + '#/')
await boot.evaluate(() => localStorage.clear())
await boot.close()
const host = await ctx.newPage()
watch(host, 'host')
await host.goto(base + '#/host?mode=rehearsal')
await host.locator('.host').waitFor()
const pres = await ctx.newPage()
watch(pres, 'presenter')
await pres.goto(base + '#/presenter?mode=rehearsal')
await pres.getByTestId('stage').waitFor()
await pres.bringToFront()
const cdpP = await ctx.newCDPSession(pres)
const cdpH = await ctx.newCDPSession(host)
await cdpP.send('Performance.enable')
await cdpH.send('Performance.enable')

const t0 = Date.now()
const elapsedMin = () => (Date.now() - t0) / 60000
const sleep = (ms) => host.waitForTimeout(ms)

async function metrics(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics')
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]))
  return { heapUsedMB: +(m.JSHeapUsedSize / 1048576).toFixed(2), heapTotalMB: +(m.JSHeapTotalSize / 1048576).toFixed(2), nodes: m.Nodes, listeners: m.JSEventListeners, documents: m.Documents }
}
async function fps() {
  return pres.evaluate(
    () =>
      new Promise((res) => {
        let n = 0
        let worst = 0
        let last = performance.now()
        const start = last
        const step = (t) => {
          n++
          worst = Math.max(worst, t - last)
          last = t
          if (t - start < 2000) requestAnimationFrame(step)
          else res({ fps: +((n * 1000) / (t - start)).toFixed(1), worstFrameMs: +worst.toFixed(1) })
        }
        requestAnimationFrame(step)
      }),
  )
}
let cycles = 0
let lastScene = ''
async function sample(tag = '') {
  try {
    const [p, h, f, diag] = await Promise.all([metrics(cdpP), metrics(cdpH), fps(), pres.evaluate(() => window.__xmas26diag?.() ?? null)])
    const row = { t: new Date().toISOString(), min: +elapsedMin().toFixed(2), tag, cycles, scene: lastScene, presenter: p, host: h, ...f, diag, errors: errors.length, external: external.length }
    fs.appendFileSync(samplesFile, JSON.stringify(row) + '\n')
    log(`sample ${tag || ''} min=${row.min} heap=${p.heapUsedMB}MB nodes=${p.nodes} listeners=${p.listeners} fps=${f.fps} particles=${diag?.particles} audioNodes=${diag?.audioNodes} errors=${errors.length}`)
    return row
  } catch (e) {
    log(`sample failed: ${e.message}`)
  }
}

async function dialogOk(input) {
  const dlg = host.locator('.dlg')
  await dlg.waitFor({ timeout: 5000 })
  if (input !== undefined) await dlg.locator('.field input, .field textarea').first().fill(input)
  const checks = dlg.locator('input[type=checkbox]')
  for (let i = 0; i < (await checks.count()); i++) await checks.nth(i).check()
  await dlg.locator('.btns button').last().click()
  await host.waitForTimeout(300)
}
async function go(id) {
  lastScene = id
  await host.locator('.rail button', { hasText: id }).click()
  await sleep(1200)
}
async function btn(name) {
  await host.getByRole('button', { name }).first().click()
}

// ---- 取樣排程：每 60 秒；第 60、90 分鐘另標記
let nextSample = 0
const marks = new Set([60, 90].filter((m) => m <= MINUTES))
async function maybeSample() {
  if (Date.now() >= nextSample) {
    nextSample = Date.now() + 60000
    const m = Math.round(elapsedMin())
    let tag = ''
    for (const k of marks) if (elapsedMin() >= k - 0.5) {
      tag = `T+${k}min`
      marks.delete(k)
    }
    await sample(tag || (m === 0 ? 'start' : ''))
  }
}
async function wait(ms) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    await maybeSample()
    await sleep(Math.max(1, Math.min(1000, end - Date.now())))
  }
}

async function cycle() {
  await go('S01'); await wait(4000)
  await go('S02'); await host.keyboard.press('Space'); await wait(21000)
  await go('S03'); await wait(15000)
  await go('S04')
  for (let i = 0; i < 8; i++) {
    const st = await host.evaluate(() => JSON.parse(localStorage.getItem('xmas26:rehearsal:auth')).data.bingo)
    if (st.drawn.length >= 50) break
    if (st.paused) await btn(/恢復抽號/)
    if (i === 4) await btn(/快速抽號/)
    await host.keyboard.press('Space')
    await wait(i >= 4 ? 1800 : 3200)
  }
  // Gate 2.1：積分制，需名冊與點選作答同仁
  await go('S05')
  if (!(await host.evaluate(() => JSON.parse(localStorage.getItem('xmas26:rehearsal:auth')).data.roster.length))) await btn('填入測試名稱')
  await host.locator('.qlist .qrow .q').nth(cycles % 3).click()
  await btn('顯示故事提示'); await wait(2500)
  await host.locator('[data-testid=people] button').nth(cycles % 3).click()
  await host.getByTestId('judge-right').click(); await wait(1500)
  await btn('揭曉答案'); await wait(3000)
  await host.getByTestId('board-toggle').click(); await wait(3000)
  await host.getByTestId('board-toggle').click()
  await go('S06')
  await host.locator('.qlist .qrow .q').nth(cycles % 3).click()
  await wait(1500)
  await host.locator('[data-testid=people] button').nth(3 + (cycles % 3)).click()
  const opt = host.locator('.opts button').first()
  if (await opt.count()) await opt.click()
  await host.getByTestId('judge-wrong').click(); await wait(1500)
  await btn('揭曉答案'); await wait(3000)
  await go('S07')
  for (const l of [/2 懸念/, /3 聖誕老人登場/, /4 請看椅子底下/, /5 開放領取/]) { await btn(l); await wait(2500) }
  await go('S08')
  for (const l of [/2 綠袋 3-2-1/, /3 綠袋打開/, /4 紅袋 3-2-1/, /5 紅袋打開/, /6 誰拿到千元/]) { await btn(l); await wait(3500) }
  await go('S09'); await wait(5000)
  await btn(/合照/); await wait(3000); await btn(/合照/)
  // 每 3 輪：緊急停止 2 秒再恢復；重設彩排（清空抽號，下一輪重新開始）
  if (cycles % 3 === 2) {
    await host.locator('.estop').click(); await wait(2000); await host.locator('.estop').click()
    await btn(/維護/)
    await btn(/重設彩排/)
    await dialogOk()
    await btn('關閉')
    await wait(1500)
  }
  cycles++
}

log(`start base=${base} minutes=${MINUTES}`)
await maybeSample()
while (elapsedMin() < MINUTES) {
  try {
    await cycle()
  } catch (e) {
    errors.push({ t: Date.now(), page: 'runner', kind: 'runner', msg: e.message.split('\n')[0] })
    log(`cycle error: ${e.message.split('\n')[0]}`)
    await host.keyboard.press('Escape').catch(() => {})
    await host.waitForTimeout(500)
    if (await host.locator('.dlg').count()) await host.locator('.dlg .btns button').first().click().catch(() => {})
    if ((await host.locator('.stopbar').count()) > 0) await host.locator('.estop').click().catch(() => {})
  }
}
nextSample = 0
for (const k of marks) marks.delete(k)
await sample(`T+${MINUTES}min-final`)
const summary = { base, minutes: MINUTES, cycles, startedAt: new Date(t0).toISOString(), endedAt: new Date().toISOString(), errors, external }
fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2))
log(`done cycles=${cycles} errors=${errors.length} external=${external.length}`)
await browser.close()
