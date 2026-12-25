import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { authState, blockExternal, collectErrors, confirmDialog, expectWriter, goScene, openHost, openPresenter, pubRaw, resetStorage } from './helpers'

/**
 * Gate 2.1 E2E：立即開始、積分、排行榜、同分決勝、結算發獎、S06 回饋殘留、Bingo 版面。
 * 截圖輸出 docs/gate2.1/screenshots（不覆蓋 Gate 1／Gate 2 證據）。
 */
// Gate 3 起以 XMAS21_SHOTS／XMAS21_OUT 指定輸出，避免覆蓋 Gate 2.1 原始證據
const SHOTS = path.resolve(process.env.XMAS21_SHOTS ?? 'docs/gate2.1/screenshots')
const OUT = path.resolve(process.env.XMAS21_OUT ?? 'docs/gate2.1/test-results')
fs.mkdirSync(SHOTS, { recursive: true })
fs.mkdirSync(OUT, { recursive: true })
const BANK = JSON.parse(fs.readFileSync(path.resolve('config/QUESTION-BANK.json'), 'utf-8'))
const zq = (id: string) => BANK.zhuyin.find((q: any) => q.id === id)
const qq = (id: string) => BANK.quiz.find((q: any) => q.id === id)
const issued = (s: any) => s.awards.filter((a: any) => a.status === 'issued')

async function snap(p: Page, name: string) {
  await p.bringToFront()
  await p.waitForTimeout(200)
  await p.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}
type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

async function pickQ(host: Page, id: string) {
  await host.locator('.qlist button', { hasText: new RegExp(`(?<![A-Z])${id}(?!\\d)`) }).first().click()
  await expect.poll(async () => (await authState(host)).qa[id.startsWith('Q') ? 'quiz' : 'zhuyin'].currentId).toBe(id)
}
async function person(host: Page, name: string) {
  await host.getByTestId('people').getByRole('button', { name: new RegExp(`^${name}`) }).click()
}
async function right(host: Page, name: string) {
  await person(host, name)
  await host.getByTestId('judge-right').click()
}
async function wrong(host: Page, name: string) {
  await person(host, name)
  await host.getByTestId('judge-wrong').click()
}

test.describe.configure({ mode: 'serial' })

test('立即開始活動：延後 5 分鐘、單擊進 S02 自動播放；雙擊與連按 Space 不重複啟動', async ({ context }) => {
  const external: string[] = []
  const errors: string[] = []
  await blockExternal(context, external)
  await resetStorage(context)
  const host = await openHost(context)
  await expectWriter(host)
  const pres = await openPresenter(context)
  collectErrors(host, errors)
  collectErrors(pres, errors)

  // 延後 5 分鐘：權威狀態記錄，投影讀同一目標時間
  await host.getByRole('button', { name: '延後 5 分鐘' }).click()
  await expect.poll(async () => (await authState(host)).standby.delayedMs).toBe(300_000)
  const target = (await authState(host)).standby.targetAt
  await expect.poll(async () => JSON.parse(await pubRaw(pres)).data.standby.targetAt).toBe(target)
  await expect(host.locator('.panel .cd')).toContainText('已延後 5 分')
  await snap(host, 'H-S01-start-now-1920')
  await snap(pres, 'P-S01-standby')
  await host.getByRole('button', { name: '恢復 12:00' }).click()

  // 雙擊「立即開始活動」＋ 連按 Space 5 次
  const t0 = Date.now()
  await host.getByTestId('start-now').dblclick()
  for (let i = 0; i < 5; i++) await host.keyboard.press('Space')
  await expect.poll(async () => (await authState(host)).scene).toBe('S02')
  let s = await authState(host)
  expect(s.opening.status).toBe('playing')
  expect(s.opening.playId).toBe(1)
  const startLogs = s.log.filter((l: any) => String(l.summary).includes('立即開始活動'))
  expect(startLogs.length).toBe(1)
  await expect(pres.locator('.s02, [class*="s02"]').first()).toBeVisible()
  await pres.waitForTimeout(Math.max(0, 1_200 - (Date.now() - t0)))
  await snap(pres, 'P-S02-start-now-01s')
  // 投影重新整理不重新開始：進度由權威狀態決定
  await pres.reload()
  await expect(pres.getByTestId('stage')).toBeVisible()
  await pres.waitForTimeout(8_000)
  s = await authState(host)
  expect(s.opening.playId).toBe(1)
  expect(s.opening.status).toBe('playing')
  await snap(pres, 'P-S02-start-now-10s')
  // 暫停、繼續、跳過、重播仍可用
  await host.keyboard.press('Space')
  await expect.poll(async () => (await authState(host)).opening.status).toBe('paused')
  await host.keyboard.press('Space')
  await expect.poll(async () => (await authState(host)).opening.status).toBe('playing')
  await host.getByRole('button', { name: '跳到定格' }).click()
  await expect.poll(async () => (await authState(host)).opening.status).not.toBe('playing')
  await host.getByRole('button', { name: /重播/ }).first().click()
  await expect.poll(async () => (await authState(host)).opening.playId).toBe(2)
  // 進入 S03 之後，Space 不會回頭啟動開場（S03 的主要操作不是開場）
  await goScene(host, 'S03')
  for (let i = 0; i < 3; i++) await host.keyboard.press('Space')
  await host.waitForTimeout(300)
  s = await authState(host)
  expect(s.scene).toBe('S03')
  expect(s.opening.playId).toBe(2)
  expect(external).toEqual([])
  expect(errors).toEqual([])
  fs.writeFileSync(path.join(OUT, 'e2e-start-now.json'), JSON.stringify({ playIdAfterDblclickAndSpace: 1, startLogs: startLogs.length, external: external.length }, null, 2))
})

test('S05 注音積分：暖身不計分、答對答錯、排行榜、同分決勝、確認發獎；投影不提前取得答案', async ({ context }) => {
  test.setTimeout(240_000)
  const external: string[] = []
  const errors: string[] = []
  await blockExternal(context, external)
  await resetStorage(context)
  const host = await openHost(context)
  const pres = await openPresenter(context)
  collectErrors(host, errors)
  collectErrors(pres, errors)
  await goScene(host, 'S05')
  await host.getByRole('button', { name: '填入測試名稱' }).click()
  await expect.poll(async () => (await authState(host)).roster.length).toBe(8)

  // 暖身 W00：不計分
  await pickQ(host, 'W00')
  await expect(pres.locator('.tile')).toHaveCount(3)
  expect(await pubRaw(pres)).not.toContain('紅綠燈')
  await right(host, '測試08')
  await host.getByRole('button', { name: '揭曉答案' }).click()
  await pres.waitForTimeout(1_800)
  await snap(pres, 'P-S05-warmup-W00')
  const wa = (await authState(host)).attempts.at(-1)
  expect([wa.kind, wa.points]).toEqual(['warmup', 0])

  // 主賽：測試01 M01(1)+N01(1)=2、測試04 S03(2)、測試03 S01(1)、測試02 M02(1)
  await pickQ(host, 'M01')
  const raw = await pubRaw(pres)
  for (const q of BANK.zhuyin) expect(raw).not.toContain(q.answer)
  await host.getByRole('button', { name: '顯示故事提示' }).click()
  await pres.waitForTimeout(1_200)
  await snap(pres, 'P-S05-question-M01')
  await right(host, '測試01')
  await pres.waitForTimeout(500)
  await expect(pres.locator('.banner.score')).toContainText('測試01')
  await expect(pres.locator('.banner.score')).toContainText('+1 分')
  await host.getByRole('button', { name: '揭曉答案' }).click()
  await pres.waitForTimeout(2_000)
  await snap(pres, 'P-S05-scored-banner')
  await snap(host, 'H-S05-scoring-1920')

  await pickQ(host, 'S01')
  await wrong(host, '測試02')
  await expect(host.getByTestId('people').getByRole('button', { name: /^測試02/ })).toBeDisabled()
  await right(host, '測試03')
  await pickQ(host, 'N01')
  await right(host, '測試01')
  await expect(pres.locator('.banner.score')).toContainText('累計 2 分')
  // 每三題提示揭曉排行榜（主持人手動）
  await expect(host.locator('.side')).toContainText('可揭曉一次排行榜')
  await host.getByTestId('board-toggle').click()
  await pres.waitForTimeout(1_800)
  await expect(pres.locator('.board-wrap')).toBeVisible()
  await snap(pres, 'P-S05-leaderboard-3q')
  await host.getByTestId('board-toggle').click()
  await pickQ(host, 'M02')
  await right(host, '測試02')
  await pickQ(host, 'S03')
  await right(host, '測試04')

  // 七字題：與倒數不重疊；故事＋追加提示同時顯示
  await pickQ(host, 'N06')
  await host.getByRole('button', { name: '20 秒' }).first().click()
  await host.getByRole('button', { name: /開始倒數/ }).click()
  await host.getByRole('button', { name: '顯示故事提示' }).click()
  await host.getByRole('button', { name: '追加提示' }).click()
  await pres.waitForTimeout(1_800)
  const tiles = await pres.locator('.tiles').boundingBox()
  const timer = await pres.locator('.timer-pos').boundingBox()
  if (timer) expect(overlap(tiles!, timer)).toBe(false)
  const hints = await pres.locator('.hints').boundingBox()
  expect(hints!.y).toBeGreaterThanOrEqual(tiles!.y + tiles!.height - 1)
  await snap(pres, 'P-S05-7char-N06-hints')
  await host.getByRole('button', { name: '揭曉答案' }).click()
  await host.getByRole('button', { name: '跳過不計分' }).click()
  await confirmDialog(host)

  // 結算：測試01 2、測試04 2 直接得獎；測試03、測試02 同 1 分爭 1 名額
  await host.getByTestId('settle').click()
  await confirmDialog(host)
  await expect.poll(async () => (await authState(host)).contest.zhuyin.status).toBe('settling')
  await pres.waitForTimeout(2_000)
  await expect(pres.locator('.board-wrap .tag.tie')).toHaveCount(2)
  await snap(pres, 'P-S05-final-board-tie')
  await snap(host, 'H-S05-settle-tiebreak-1920')
  expect(issued(await authState(host))).toHaveLength(0)
  // 決勝題 M04：只有同分者可答
  await host.getByTestId('tiebreak-q').filter({ hasText: 'M04' }).click()
  await expect(host.getByTestId('people').getByRole('button', { name: /^測試01/ })).toBeDisabled()
  await wrong(host, '測試02')
  await right(host, '測試03')
  await pres.waitForTimeout(800)
  await snap(pres, 'P-S05-tiebreak-question')
  await host.getByTestId('confirm-awards').click()
  await confirmDialog(host)
  await expect.poll(async () => issued(await authState(host)).filter((a: any) => a.bucket === 'S05').length).toBe(3)
  const s = await authState(host)
  expect(issued(s).map((a: any) => a.playerLabel).sort()).toEqual(['測試01', '測試03', '測試04'])
  // 主賽積分不因決勝改變
  expect(s.attempts.filter((a: any) => a.kind === 'main' && a.result === 'correct' && !a.voided).length).toBe(5)
  await pres.waitForTimeout(2_500)
  await snap(pres, 'P-S05-final-awarded')
  // 重整後一致
  await pres.reload()
  await expect(pres.locator('.board-wrap .tag.win')).toHaveCount(3)
  await host.reload()
  await expect.poll(async () => issued(await authState(host)).length).toBe(3)
  expect(external).toEqual([])
  expect(errors).toEqual([])
})

test('S06 搶答：快速連續操作無「答錯，換人搶！」殘留；長題字級；4 人同分公平抽籤後發獎', async ({ context }) => {
  test.setTimeout(240_000)
  const external: string[] = []
  const errors: string[] = []
  await blockExternal(context, external)
  await resetStorage(context)
  const host = await openHost(context)
  const pres = await openPresenter(context)
  collectErrors(host, errors)
  collectErrors(pres, errors)
  await goScene(host, 'S06')
  await host.getByRole('button', { name: '填入測試名稱' }).click()
  await expect.poll(async () => (await authState(host)).roster.length).toBe(8)
  const flash = pres.getByTestId('judge-flash')

  // 9.2 情境 1：答錯後立刻揭曉 → 回饋必須立即消失，不得殘留在揭曉畫面
  await pickQ(host, 'Q01')
  const wrongKey = ['A', 'B', 'C', 'D'].find((k) => k !== qq('Q01').correctKey)!
  await person(host, '測試05')
  await host.locator('.opts button', { hasText: new RegExp(`^${wrongKey}`) }).click()
  await host.getByTestId('judge-wrong').click()
  await expect(flash).toBeVisible()
  await host.getByRole('button', { name: '揭曉答案' }).click()
  await expect(flash).toHaveCount(0, { timeout: 300 })
  await pres.waitForTimeout(2_200) // 舊 callback 的時間點過後仍不得恢復
  await expect(flash).toHaveCount(0)
  await expect(pres.locator('.opt.correct')).toHaveCount(1)
  await snap(pres, 'P-S06-quiz-revealed-clean')
  // 9.2 情境 2：答錯後 100ms 內換下一題
  await pickQ(host, 'Q07')
  await wrong(host, '測試06')
  await host.waitForTimeout(80)
  await pickQ(host, 'Q14')
  await expect(flash).toHaveCount(0, { timeout: 300 })
  await pres.waitForTimeout(2_000)
  await expect(flash).toHaveCount(0)
  // 9.2 情境 3：答錯後重新整理投影 → 不重播過期回饋
  await wrong(host, '測試06')
  await pres.reload()
  await expect(pres.getByTestId('stage')).toBeVisible()
  await pres.waitForTimeout(1_000)
  await expect(flash).toHaveCount(0)
  // 9.2 情境 4：連續兩次答錯（不同人）只顯示最新一次
  await wrong(host, '測試07')
  await wrong(host, '測試08')
  await expect(flash).toHaveCount(1)
  await expect(flash).toContainText('測試08')
  await host.getByRole('button', { name: '揭曉答案' }).click()
  await expect(flash).toHaveCount(0, { timeout: 300 })

  // 計分：測試01 Q08、測試02 Q09？→ 以 1 分題造成 4 人同分 1 分爭 3 名額
  for (const [q, n] of [
    ['Q08', '測試01'],
    ['Q11', '測試02'],
  ] as const) {
    await pickQ(host, q)
    await right(host, n)
  }
  // Q11 為 3 分題，改用 1 分備用題前先更正示範：誤點 → 更正（保留紀錄）
  await host.locator('.att', { hasText: 'Q11' }).getByRole('button', { name: '更正' }).click()
  await confirmDialog(host, { input: '誤點題目（示範更正）' })
  await expect.poll(async () => (await authState(host)).attempts.filter((a: any) => a.voided).length).toBe(1)
  await expect(host.locator('.att.voided')).toContainText('誤點題目')
  // 加入 1 分備用題 Q13 到正式題，供測試02 得分
  await host.getByRole('button', { name: '調整' }).click()
  await host.locator('.qrow', { hasText: 'Q13' }).getByRole('button', { name: '＋正式' }).click()
  await host.getByRole('button', { name: '完成' }).click()
  await pickQ(host, 'Q13')
  await right(host, '測試02')
  await pickQ(host, 'Q01')
  await right(host, '測試03')
  await pickQ(host, 'Q14')
  await right(host, '測試04')

  // 長題 Q18（65 字）：題目不與選項重疊
  await pickQ(host, 'Q18')
  await pres.waitForTimeout(1_800)
  const pr = await pres.locator('.prompt').boundingBox()
  const op = await pres.locator('.opts').boundingBox()
  expect(pr!.y + pr!.height).toBeLessThanOrEqual(op!.y + 1)
  await snap(pres, 'P-S06-long-Q18')
  await host.getByRole('button', { name: '揭曉答案' }).click()
  await host.getByRole('button', { name: '跳過不計分' }).click()
  await confirmDialog(host)

  // 結算：4 人同 1 分爭 3 名額 → 時間不足公平抽籤 → 確認抽籤 → 確認發獎
  await host.getByTestId('settle').click()
  await confirmDialog(host)
  await pres.waitForTimeout(2_000)
  await expect(pres.locator('.board-wrap .tag.tie')).toHaveCount(4)
  await snap(pres, 'P-S06-final-board-tie')
  await host.getByRole('button', { name: '時間不足：公平抽籤' }).click()
  await confirmDialog(host)
  await expect(pres.locator('.lot-overlay')).toBeVisible()
  await pres.waitForTimeout(4_800)
  const w1 = (await pres.locator('.cand.win b').allTextContents()).sort()
  expect(w1).toHaveLength(3)
  await snap(pres, 'P-S06-tiebreak-lottery')
  await pres.reload()
  await expect(pres.locator('.lot-overlay')).toBeVisible()
  expect((await pres.locator('.cand.win b').allTextContents()).sort()).toEqual(w1)
  expect(issued(await authState(host))).toHaveLength(0)
  await host.getByRole('button', { name: /確認並登記得主|確認抽籤/ }).click()
  await confirmDialog(host)
  await host.getByRole('button', { name: '關閉投影抽籤畫面' }).click().catch(() => {})
  await snap(host, 'H-S06-confirm-awards-1920')
  await host.getByTestId('confirm-awards').click()
  await confirmDialog(host)
  await expect.poll(async () => issued(await authState(host)).filter((a: any) => a.bucket === 'S06').length).toBe(3)
  expect(issued(await authState(host)).map((a: any) => a.playerLabel).sort()).toEqual(w1)
  await pres.waitForTimeout(2_500)
  // 發獎後：3 位得主在分界線上方，落選的同分者不以金色強調
  await expect(pres.locator('.board-wrap .row.win')).toHaveCount(3)
  await expect(pres.locator('.board-wrap .row.out')).toHaveCount(1)
  await expect(pres.locator('.board-wrap .row.out.zone')).toHaveCount(0)
  await expect(pres.locator('.board-wrap li:nth-child(4)')).toHaveClass(/cut/)
  await snap(pres, 'P-S06-final-awarded')
  await host.setViewportSize({ width: 1280, height: 720 })
  await snap(host, 'H-S06-final-1280')
  await host.setViewportSize({ width: 1920, height: 1080 })

  // CSV 匯出含名冊、積分、決勝、得獎
  await goScene(host, 'S09')
  await host.getByRole('button', { name: /維護/ }).click()
  const [dl] = await Promise.all([host.waitForEvent('download'), host.getByRole('button', { name: '匯出活動紀錄 CSV' }).click()])
  const p = path.join(OUT, 'e2e-export-activity.csv')
  await dl.saveAs(p)
  const csv = fs.readFileSync(p, 'utf-8')
  for (const k of ['參賽者', '作答', '名次', '結算', '決勝', '紅袋', '誤點題目']) expect(csv).toContain(k)
  expect(external).toEqual([])
  expect(errors).toEqual([])
})

test('S04 版面：號碼板不遮揭號圓框、拱門不穿過標題（1920 與 720）', async ({ context }) => {
  await resetStorage(context)
  const host = await openHost(context)
  for (const vp of [
    { width: 1920, height: 1080, tag: '1920' },
    { width: 1280, height: 720, tag: '720' },
  ]) {
    const pres = await context.newPage()
    await pres.setViewportSize(vp)
    await pres.goto('/#/presenter?mode=rehearsal')
    await expect(pres.getByTestId('stage')).toBeVisible()
    if (vp.tag === '1920') {
      await goScene(host, 'S04')
      for (let i = 0; i < 3; i++) {
        await host.keyboard.press('Space')
        await host.waitForTimeout(2_600)
      }
    }
    await pres.bringToFront()
    await pres.waitForTimeout(1_500)
    const ring = await pres.locator('.podium .ring').boundingBox()
    const board = await pres.locator('.s04 .board').boundingBox()
    expect(overlap(ring!, board!)).toBe(false)
    const machine = await pres.locator('.machine-pos').boundingBox()
    expect(ring!.x).toBeGreaterThan(machine!.x + 0) // 揭號台位於抽球機右側
    const titleBottom = await pres.locator('.s04 .head h1').evaluate((el) => {
      const r = document.createRange()
      r.selectNodeContents(el)
      return r.getBoundingClientRect().bottom
    })
    const archTop = await pres.locator('.arches').evaluate((svg: SVGSVGElement) => {
      const paths = [...svg.querySelectorAll('path')] as SVGPathElement[]
      const k = svg.getBoundingClientRect().height / 1080
      return Math.min(...paths.map((p) => p.getBBox().y)) * k + svg.getBoundingClientRect().top - 8 * k
    })
    expect(archTop).toBeGreaterThan(titleBottom)
    // 未抽號碼可辨識（不透明度提高），仍與已抽金色明顯不同
    const [unColor, hitBg] = await pres.evaluate(() => {
      const un = document.querySelector('.s04 .grid span:not(.hit):not(.last)') as HTMLElement
      const hit = document.querySelector('.s04 .grid span.hit, .s04 .grid span.last') as HTMLElement
      return [getComputedStyle(un).color, getComputedStyle(hit).backgroundImage]
    })
    expect(unColor).toMatch(/rgba\(226, 236, 230, 0\.6/)
    expect(hitBg).toContain('radial-gradient')
    await snap(pres, `P-S04-layout-${vp.tag}`)
    await pres.close()
  }
})

test('720 投影：七字注音、長搶答題、排行榜不溢出', async ({ context }) => {
  await resetStorage(context)
  const host = await openHost(context)
  const pres = await context.newPage()
  await pres.setViewportSize({ width: 1280, height: 720 })
  await pres.goto('/#/presenter?mode=rehearsal')
  await expect(pres.getByTestId('stage')).toBeVisible()
  await goScene(host, 'S05')
  await host.getByRole('button', { name: '填入測試名稱' }).click()
  await pickQ(host, 'N05')
  await host.getByRole('button', { name: '顯示故事提示' }).click()
  await host.getByRole('button', { name: '追加提示' }).click()
  await right(host, '測試01')
  await snap(pres, 'P720-S05-7char-scored')
  await host.getByTestId('board-toggle').click()
  await pres.waitForTimeout(1_800)
  const b = await pres.locator('.board-wrap .board').boundingBox()
  expect(b!.y + b!.height).toBeLessThanOrEqual(721)
  expect(b!.x + b!.width).toBeLessThanOrEqual(1281)
  await snap(pres, 'P720-S05-leaderboard')
  await goScene(host, 'S06')
  await pickQ(host, 'Q16')
  await pres.waitForTimeout(1_800)
  const pr = await pres.locator('.prompt').boundingBox()
  const op = await pres.locator('.opts').boundingBox()
  expect(pr!.y + pr!.height).toBeLessThanOrEqual(op!.y + 1)
  expect(op!.y + op!.height).toBeLessThanOrEqual(721)
  await snap(pres, 'P720-S06-long-Q16')
})
