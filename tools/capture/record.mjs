// Gate 2 操作錄影：以 Playwright recordVideo 錄下「實際程式畫面」（投影端＋主持端各一支 webm）。
//   node tools/capture/record.mjs <baseUrl> <outDir> [scenario...]
// 情境：opening bingo zhuyin quiz mystery finale
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const [base = 'http://127.0.0.1:5181/', out = 'docs/gate2/videos', ...only] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })
const cards = JSON.parse(fs.readFileSync('config/bingo-cards.json', 'utf-8')).cards
const browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] })

async function dialogOk(host, input) {
  const dlg = host.locator('.dlg')
  await dlg.waitFor()
  if (input !== undefined) await dlg.locator('.field input, .field textarea').first().fill(input)
  const checks = dlg.locator('input[type=checkbox]')
  for (let i = 0; i < (await checks.count()); i++) await checks.nth(i).check()
  await dlg.locator('.btns button').last().click()
  await host.waitForTimeout(400)
}
const btn = (host, name) => host.getByRole('button', { name }).first().click()
async function go(host, id) {
  await host.locator('.rail button', { hasText: id }).click()
  await host.waitForTimeout(1200)
}

/** setup：在不錄影的情境內準備狀態；scene：錄影期間的實際操作 */
async function record(name, setup, scene) {
  const tmp = path.join(out, '_tmp_' + name)
  // 先在無錄影的 context 準備 localStorage 狀態，再把狀態帶進錄影 context
  const prep = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
  const p0 = await prep.newPage()
  await p0.goto(base + '#/')
  await p0.evaluate(() => localStorage.clear())
  let storage = null
  if (setup) {
    const h = await prep.newPage()
    await h.goto(base + '#/host?mode=rehearsal')
    await h.locator('.host').waitFor()
    await setup(h)
    await h.waitForTimeout(800)
    await h.close()
  }
  storage = await p0.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage))))
  await prep.close()

  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, recordVideo: { dir: tmp, size: { width: 1920, height: 1080 } } })
  await ctx.addInitScript((s) => {
    if (!sessionStorage.getItem('xmas26-seeded')) {
      const o = JSON.parse(s)
      for (const k of Object.keys(o)) localStorage.setItem(k, o[k])
      sessionStorage.setItem('xmas26-seeded', '1')
    }
  }, storage)
  const pres = await ctx.newPage()
  await pres.goto(base + '#/presenter?mode=rehearsal')
  await pres.getByTestId('stage').waitFor()
  const host = await ctx.newPage()
  await host.goto(base + '#/host?mode=rehearsal')
  await host.locator('.host').waitFor()
  await pres.bringToFront()
  await host.waitForTimeout(1500)
  await scene(host, pres)
  await host.waitForTimeout(1500)
  const pv = pres.video()
  const hv = host.video()
  await ctx.close()
  fs.renameSync(await pv.path(), path.join(out, `${name}-presenter.webm`))
  fs.renameSync(await hv.path(), path.join(out, `${name}-host.webm`))
  fs.rmSync(tmp, { recursive: true, force: true })
  console.log('recorded', name)
}

const S = {
  async opening() {
    await record('S02-opening-20s', async (h) => go(h, 'S02'), async (host) => {
      await host.keyboard.press('Space')
      await host.waitForTimeout(21500)
    })
  },
  async bingo() {
    await record('S04-bingo', async (h) => go(h, 'S04'), async (host, pres) => {
      for (let i = 0; i < 3; i++) { await host.keyboard.press('Space'); await host.waitForTimeout(3400) }
      await btn(host, /快速抽號/)
      for (let i = 0; i < 2; i++) { await host.keyboard.press('Space'); await host.waitForTimeout(2000) }
      await btn(host, /快速抽號/)
      // 4 張卡第一列以手動登錄補齊 → 4 人同輪 BINGO → 公平抽籤 4 取 3 → 確認
      const drawn = new Set((await host.locator('.board span.hit').allTextContents()).map((t) => Number(t.trim())))
      const four = cards.slice(0, 4)
      for (const n of [...new Set(four.flatMap((c) => c.grid[0]))].filter((n) => !drawn.has(n))) {
        await btn(host, '手動登錄備用叫號')
        await dialogOk(host, String(n))
      }
      const names = ['小明', '小華', '小美', '阿傑']
      for (let i = 0; i < 4; i++) {
        await host.getByPlaceholder('卡號 01–15').fill(four[i].cardId)
        await host.getByPlaceholder('持卡人名稱').fill(names[i])
        await host.getByRole('button', { name: '核對', exact: true }).click()
        await host.waitForTimeout(700)
      }
      await btn(host, /公平抽籤（4 取 3）/)
      await dialogOk(host)
      await host.waitForTimeout(6000)
      await btn(host, /確認並登記得主/)
      await dialogOk(host)
      await host.waitForTimeout(1500)
      await btn(host, '關閉投影抽籤畫面')
      await host.waitForTimeout(6000)
    })
  },
  async zhuyin() {
    await record('S05-zhuyin', async (h) => go(h, 'S05'), async (host) => {
      await host.locator('.qlist button', { hasText: 'Z01' }).click()
      await host.waitForTimeout(2500)
      await btn(host, '顯示提示'); await host.waitForTimeout(2500)
      await btn(host, /答錯/); await host.waitForTimeout(2200)
      await btn(host, '追加提示'); await host.waitForTimeout(2500)
      await btn(host, /答對/); await host.waitForTimeout(2000)
      await btn(host, '揭曉答案'); await host.waitForTimeout(3500)
      await btn(host, /登記得主並發紅袋/)
      await dialogOk(host, '小安')
      await host.waitForTimeout(4000)
    })
  },
  async quiz() {
    await record('S06-quiz', async (h) => go(h, 'S06'), async (host) => {
      await host.locator('.qlist button', { hasText: 'Q01' }).click()
      await host.waitForTimeout(2500)
      await host.locator('.opts button', { hasText: /^B/ }).click(); await host.waitForTimeout(2000)
      await btn(host, /答錯/); await host.waitForTimeout(2200)
      await host.locator('.opts button', { hasText: /^A/ }).click(); await host.waitForTimeout(2000)
      await btn(host, /答對/); await host.waitForTimeout(2200)
      await btn(host, '揭曉答案'); await host.waitForTimeout(3000)
      await btn(host, /登記得主並發紅袋/)
      await dialogOk(host, '小明')
      await host.waitForTimeout(4500)
    })
  },
  async mystery() {
    await record('S07-mystery', async (h) => go(h, 'S07'), async (host) => {
      await host.waitForTimeout(3000)
      await btn(host, /2 懸念/); await host.waitForTimeout(4500)
      await btn(host, /3 聖誕老人登場/); await host.waitForTimeout(4500)
      await btn(host, /4 請看椅子底下/); await host.waitForTimeout(3500)
      await btn(host, /5 開放領取/); await host.waitForTimeout(1500)
      for (const seat of ['01', '02', '03', '04', '05']) {
        await host.locator('.seat .num', { hasText: seat }).click()
        await dialogOk(host, `P${seat}`)
        await host.waitForTimeout(500)
      }
      await host.waitForTimeout(2500)
    })
  },
  async finale() {
    await record(
      'S08-finale',
      async (h) => {
        await go(h, 'S05')
        await h.locator('.qlist button', { hasText: 'Z01' }).click()
        await btn(h, '揭曉答案')
        await btn(h, /登記得主並發紅袋/)
        await dialogOk(h, '小安')
        await go(h, 'S08')
      },
      async (host) => {
        await host.waitForTimeout(2500)
        await btn(host, /2 綠袋 3-2-1/); await host.waitForTimeout(4200)
        await btn(host, /3 綠袋打開/); await host.waitForTimeout(3500)
        await btn(host, /4 紅袋 3-2-1/); await host.waitForTimeout(4200)
        await btn(host, /5 紅袋打開/); await host.waitForTimeout(3500)
        await btn(host, /6 誰拿到千元/); await host.waitForTimeout(4500)
        await host.locator('.center select').selectOption({ index: 1 })
        await btn(host, '確認得主…')
        await dialogOk(host)
        await btn(host, /播放千元大獎慶祝/)
        await host.waitForTimeout(11000)
      },
    )
  },
}

for (const k of only.length ? only : Object.keys(S)) await S[k]()
await browser.close()
