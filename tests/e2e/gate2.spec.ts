import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import {
  authState,
  blockExternal,
  cards,
  collectErrors,
  confirmDialog,
  expectWriter,
  goScene,
  openHost,
  openPresenter,
  resetStorage,
} from './helpers'

/**
 * Gate 2 補充驗證（全部經由 Host 介面操作，與現場相同路徑）。
 * 結果另存於 docs/gate2/test-results/。
 */
// Gate 2.1 起以 XMAS_OUT 指定輸出目錄，避免覆蓋 Gate 2 原始證據
const OUT = path.resolve(process.env.XMAS_OUT ?? 'docs/gate2/test-results')
fs.mkdirSync(OUT, { recursive: true })

const issued = (s: any) => s.awards.filter((a: any) => a.status === 'issued')
const bucket = (s: any, b: string) => issued(s).filter((a: any) => a.bucket === b).length
const green = (s: any) => s.green.claims.filter((c: any) => c.status === 'claimed')

/** Gate 2.1：注音／搶答改為積分制，選同仁答對 → 揭曉（不直接發紅袋） */
async function qaScore(host: Page, qid: string, label: string) {
  await host.locator('.qlist button', { hasText: qid }).first().click()
  await host.getByTestId('people').getByRole('button', { name: new RegExp(`^${label}`) }).click()
  await host.getByTestId('judge-right').click()
  await host.getByRole('button', { name: '揭曉答案' }).click()
  await expect.poll(async () => (await authState(host)).attempts.some((a: any) => a.questionId === qid && a.result === 'correct')).toBe(true)
}
async function addRoster(host: Page, names: string[]) {
  for (const n of names) {
    await host.getByTestId('roster-input').fill(n)
    await host.getByTestId('roster-input').press('Enter')
  }
}
async function settleAndConfirm(host: Page) {
  await host.getByTestId('settle').click()
  await confirmDialog(host)
  await host.getByTestId('confirm-awards').click()
  await confirmDialog(host)
}

test('整場獎品帳（介面操作）：紅袋 9 份含千元、綠袋 15 人、加碼、跨遊戲得獎；JSON 匯出／下載／匯入／恢復', async ({ context }) => {
  test.setTimeout(420_000)
  const errors: string[] = []
  const external: string[] = []
  await blockExternal(context, external)
  await resetStorage(context)
  const host = await openHost(context)
  await expectWriter(host)
  const pres = await openPresenter(context)
  collectErrors(host, errors)
  collectErrors(pres, errors)

  // ---- S04：4 張卡同輪 BINGO → 公平抽籤 4 取 3
  await goScene(host, 'S04')
  const four = cards().slice(0, 4)
  for (const n of [...new Set(four.flatMap((c) => c.grid[0]))]) {
    await host.getByRole('button', { name: '手動登錄備用叫號' }).click()
    await confirmDialog(host, { input: String(n) })
  }
  const names = ['小明', '小華', '小美', '阿傑']
  for (let i = 0; i < 4; i++) {
    await host.getByPlaceholder('卡號 01–15').fill(four[i].cardId)
    await host.getByPlaceholder('持卡人名稱').fill(names[i])
    await host.getByRole('button', { name: '核對', exact: true }).click()
    await expect(host.locator('.verify .okbox, .verify .badbox').first()).toContainText(`卡 ${four[i].cardId}`)
  }
  await host.getByRole('button', { name: /公平抽籤（4 取 3）/ }).click()
  await confirmDialog(host)
  await pres.waitForTimeout(4_800)
  await host.getByRole('button', { name: /確認並登記得主/ }).click()
  await confirmDialog(host)
  await host.getByRole('button', { name: '關閉投影抽籤畫面' }).click()
  let s = await authState(host)
  expect(bucket(s, 'S04')).toBe(3)
  const bingoWinners: string[] = issued(s).filter((a: any) => a.refType === 'card').map((a: any) => a.playerLabel)
  const repeat = bingoWinners[0]
  // 同一位 Bingo 得主換一張已連線的卡：核對結果必須為無效
  const c5 = cards()[4]
  for (const n of c5.grid[0].filter((n) => !s.bingo.drawn.some((d: any) => d.number === n))) {
    if ((await authState(host)).bingo.paused) await host.getByRole('button', { name: /恢復抽號/ }).click()
    await host.getByRole('button', { name: '手動登錄備用叫號' }).click()
    await confirmDialog(host, { input: String(n) })
  }
  await host.getByPlaceholder('卡號 01–15').fill(c5.cardId)
  await host.getByPlaceholder('持卡人名稱').fill(repeat)
  await host.getByRole('button', { name: '核對', exact: true }).click()
  await expect.poll(async () => (await authState(host)).bingo.checks.at(-1)?.status).toBe('invalid')
  expect(bucket(await authState(host), 'S04')).toBe(3)

  // ---- S05：積分前 3 名各 1 份（Bingo 得主跨遊戲再得獎）
  await goScene(host, 'S05')
  await addRoster(host, [repeat, '小安', '小玲', '大雄'])
  await qaScore(host, 'M01', repeat)
  await qaScore(host, 'S01', '小安')
  await qaScore(host, 'N01', '小玲')
  expect(bucket(await authState(host), 'S05')).toBe(0) // 主賽不發紅袋
  await settleAndConfirm(host)
  // ---- S06：只有 2 人得分 → 2 份（同一人第三次得獎），剩 1 份給加碼
  await goScene(host, 'S06')
  await qaScore(host, 'Q01', repeat)
  await qaScore(host, 'Q07', '大雄')
  await settleAndConfirm(host)
  s = await authState(host)
  expect(issued(s)).toHaveLength(8)

  // ---- 加碼：開啟 → 公平抽籤 1 份 → 確認
  await host.getByRole('button', { name: /開啟加碼模式/ }).click()
  await confirmDialog(host)
  await host.getByRole('button', { name: /加碼抽籤/ }).click()
  await confirmDialog(host, { input: '靜香\n阿德\n小傑\n美美\n阿凱' })
  await confirmDialog(host, { input: '1' })
  await pres.waitForTimeout(4_800)
  await host.getByRole('button', { name: /確認並登記得主/ }).click()
  await confirmDialog(host)
  await expect(host.locator('.stats')).toContainText('9 / 9')
  await host.getByRole('button', { name: '關閉投影抽籤畫面' }).click()

  // ---- S07：15 個座位全部領取綠袋
  await goScene(host, 'S07')
  for (const label of [/2 懸念/, /3 聖誕老人登場/, /4 請看椅子底下/, /5 開放領取/]) await host.getByRole('button', { name: label }).click()
  for (let i = 1; i <= 15; i++) {
    const seat = String(i).padStart(2, '0')
    await host.locator('.seat .num', { hasText: seat }).click()
    await confirmDialog(host, { input: `P${seat}` })
  }
  await expect(pres.locator('.seat.ok')).toHaveCount(15)
  s = await authState(host)
  expect(green(s)).toHaveLength(15)
  expect(new Set(green(s).map((c: any) => c.seat)).size).toBe(15)

  // ---- S08：確認千元得主（從已發出的紅袋）→ 播放慶祝
  await goScene(host, 'S08')
  await host.getByRole('button', { name: /6 誰拿到千元/ }).click()
  await host.locator('.center select').selectOption({ index: 1 })
  await host.getByRole('button', { name: '確認得主…' }).click()
  await confirmDialog(host)
  await host.getByRole('button', { name: /播放千元大獎慶祝/ }).click()
  await expect(pres.locator('.grand .amount')).toContainText('1,000', { timeout: 8_000 })
  s = await authState(host)
  expect(issued(s)).toHaveLength(9)
  expect(issued(s).length + green(s).length).toBe(24)
  expect(bucket(s, 'S04')).toBe(3)
  expect(bucket(s, 'S05')).toBe(3)
  expect(bucket(s, 'S06')).toBe(2)
  expect(bucket(s, 'MAKEUP')).toBe(1)
  expect(issued(s).filter((a: any) => a.playerLabel === repeat).map((a: any) => a.bucket).sort()).toEqual(['S04', 'S05', 'S06'])
  expect(issued(s).some((a: any) => a.awardId === s.grand.awardId)).toBe(true)
  const before = { awards: issued(s).map((a: any) => a.awardId).sort(), green: green(s).map((c: any) => c.seat).sort(), grand: s.grand.awardId }

  // ---- 匯出：實際下載 JSON 與 CSV
  await host.getByRole('button', { name: /維護/ }).click()
  const [dl] = await Promise.all([host.waitForEvent('download'), host.getByRole('button', { name: '匯出完整快照 JSON' }).click()])
  const jsonPath = path.join(OUT, 'e2e-export-snapshot.json')
  await dl.saveAs(jsonPath)
  const exported = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'))
  expect(dl.suggestedFilename()).toMatch(/^xmas26-rehearsal-r\d+-.+\.json$/)
  expect(issued(exported)).toHaveLength(9)
  expect(exported.schemaVersion).toBe(2)
  expect(exported.roster.length).toBe(4)
  expect(exported.attempts.length).toBe(5)
  expect(green(exported)).toHaveLength(15)
  const [dl2] = await Promise.all([host.waitForEvent('download'), host.getByRole('button', { name: '匯出活動紀錄 CSV' }).click()])
  const csvPath = path.join(OUT, 'e2e-export-awards.csv')
  await dl2.saveAs(csvPath)
  const csv = fs.readFileSync(csvPath, 'utf-8')
  expect(csv.charCodeAt(0)).toBe(0xfeff)
  const rows = csv.trim().split('\r\n')
  expect(rows.filter((r) => r.startsWith('"紅袋"'))).toHaveLength(9)
  for (const k of ['"參賽者"', '"作答"', '"名次"', '"結算"']) expect(rows.some((r) => r.startsWith(k))).toBe(true)
  expect(rows.filter((r) => r.startsWith('"綠袋"'))).toHaveLength(15)
  expect(rows.filter((r) => r.startsWith('"千元大獎"'))).toHaveLength(1)

  // ---- 重設彩排（系統自動先下載一份）→ 狀態清空
  const [dl3] = await Promise.all([host.waitForEvent('download'), host.getByRole('button', { name: /重設彩排/ }).click().then(() => confirmDialog(host))])
  expect(dl3.suggestedFilename()).toMatch(/\.json$/)
  await expect.poll(async () => issued(await authState(host)).length).toBe(0)
  await expect(pres.locator('.s01')).toBeVisible()

  // ---- 匯入剛才下載的檔案 → 完整恢復
  await host.locator('input[type=file]').setInputFiles(jsonPath)
  await confirmDialog(host)
  await expect.poll(async () => issued(await authState(host)).length).toBe(9)
  s = await authState(host)
  expect(issued(s).map((a: any) => a.awardId).sort()).toEqual(before.awards)
  expect(green(s).map((c: any) => c.seat).sort()).toEqual(before.green)
  expect(s.grand.awardId).toBe(before.grand)
  await expect(pres.locator('.s08')).toBeVisible()

  // ---- 重新整理 Host 與投影：恢復結果不變
  await host.reload()
  await expectWriter(host)
  await pres.reload()
  await expect(pres.locator('.s08')).toBeVisible()
  s = await authState(host)
  expect(issued(s).map((a: any) => a.awardId).sort()).toEqual(before.awards)
  expect(green(s)).toHaveLength(15)

  expect(external).toEqual([])
  expect(errors).toEqual([])
  fs.writeFileSync(
    path.join(OUT, 'e2e-ledger-summary.json'),
    JSON.stringify({ red: { total: 9, S04: 3, S05: 3, S06: 2, MAKEUP: 1 }, green: 15, total: 24, grandAwardId: before.grand, crossGameRepeat: repeat, bingoWinners, restoredAfterReset: true }, null, 2),
  )
})

test('動畫控制：跳過、暫停、重播、連續操作與緊急停止都不改變結果', async ({ context }) => {
  test.setTimeout(240_000)
  const errors: string[] = []
  await resetStorage(context)
  const host = await openHost(context)
  await expectWriter(host)
  const pres = await openPresenter(context)
  collectErrors(host, errors)
  collectErrors(pres, errors)

  // ---- 開場：播放 → 暫停（進度停住）→ 繼續 → 跳到定格 → 重播 → 緊急停止（開場暫停）
  await goScene(host, 'S02')
  await host.keyboard.press('Space')
  await host.waitForTimeout(3_000)
  await host.keyboard.press('Space')
  const p1 = (await authState(host)).opening.offsetMs
  await host.waitForTimeout(1_500)
  expect((await authState(host)).opening.status).toBe('paused')
  expect((await authState(host)).opening.offsetMs).toBe(p1)
  expect(p1).toBeGreaterThan(2_500)
  await host.keyboard.press('Space')
  await host.waitForTimeout(1_000)
  expect((await authState(host)).opening.status).toBe('playing')
  await host.getByRole('button', { name: '跳到定格' }).click()
  await expect(host.locator('.center')).toContainText('已定格主視覺')
  await expect(pres.locator('.s02 .headline .meta')).toBeVisible()
  await host.getByRole('button', { name: '重播' }).click()
  await host.keyboard.press('Space')
  await host.waitForTimeout(1_200)
  await host.locator('.estop').click()
  await expect(pres.locator('.stage.frozen')).toHaveCount(1)
  const frozenAt = (await authState(host)).opening
  await host.waitForTimeout(1_500)
  expect((await authState(host)).opening).toEqual(frozenAt)
  await host.locator('.estop').click()
  await expect(pres.locator('.stage.frozen')).toHaveCount(0)

  // ---- Bingo：緊急停止會一併暫停抽號，需主持人按「恢復抽號」；投影不得顯示「核對中」
  await goScene(host, 'S04')
  expect((await authState(host)).bingo.pauseReason).toBe('emergency')
  await expect(pres.locator('.s04 .checking')).toHaveCount(0)
  await expect(host.locator('.warnbox')).toContainText('緊急停止後抽號仍暫停')
  await host.getByRole('button', { name: /恢復抽號/ }).click()
  // 抽 3 球；動畫中連按 Space 只抽一球；抽號動畫中緊急停止 → 恢復後揭曉同一號碼
  for (let i = 0; i < 3; i++) {
    await host.keyboard.press('Space')
    for (let k = 0; k < 8; k++) await host.keyboard.press('Space')
    await host.waitForTimeout(2_800)
  }
  let s = await authState(host)
  expect(s.bingo.drawn).toHaveLength(3)
  await host.keyboard.press('Space')
  await host.waitForTimeout(400)
  const pendingNumber = (await authState(host)).bingo.pending?.number
  expect(pendingNumber).toBeTruthy()
  await host.locator('.estop').click()
  await host.waitForTimeout(3_000)
  expect((await authState(host)).bingo.drawn).toHaveLength(3)
  await host.locator('.estop').click()
  await expect.poll(async () => (await authState(host)).bingo.drawn.length, { timeout: 8_000 }).toBe(4)
  s = await authState(host)
  expect(s.bingo.drawn.at(-1).number).toBe(pendingNumber)
  await expect(pres.locator('.grid span.last')).toHaveText(String(pendingNumber))
  const drawnSnapshot = JSON.stringify(s.bingo.drawn)
  await host.getByRole('button', { name: /恢復抽號/ }).click()

  // ---- 快速模式：搖獎時間縮短，結果規則不變
  await host.getByRole('button', { name: /快速/ }).first().click()
  const t0 = Date.now()
  await host.keyboard.press('Space')
  await expect.poll(async () => (await authState(host)).bingo.drawn.length, { timeout: 6_000 }).toBe(5)
  const fastMs = Date.now() - t0
  expect(fastMs).toBeLessThan(2_500)

  // ---- 連續快速切場 24 次（含動畫中切走）
  const order = ['S05', 'S06', 'S07', 'S08', 'S03', 'S04', 'S01', 'S02']
  for (let i = 0; i < 24; i++) await host.locator('.rail button', { hasText: order[i % order.length] }).click()
  await goScene(host, 'S04')
  s = await authState(host)
  expect(JSON.stringify(s.bingo.drawn.slice(0, 4))).toBe(drawnSnapshot)
  expect(s.bingo.drawn).toHaveLength(5)
  expect(issued(s)).toHaveLength(0)
  await expect(pres.locator('.s04')).toBeVisible()

  // ---- 大獎慶祝重播：不新增、不改變獎項
  await goScene(host, 'S05')
  await addRoster(host, ['小安'])
  await qaScore(host, 'M01', '小安')
  await settleAndConfirm(host)
  await goScene(host, 'S08')
  await host.getByRole('button', { name: /6 誰拿到千元/ }).click()
  await host.locator('.center select').selectOption({ index: 1 })
  await host.getByRole('button', { name: '確認得主…' }).click()
  await confirmDialog(host)
  await host.getByRole('button', { name: /播放千元大獎慶祝/ }).click()
  await host.waitForTimeout(1_500)
  const play1 = (await authState(host)).grand.playId
  await host.getByRole('button', { name: /重播大獎慶祝/ }).click()
  await host.waitForTimeout(800)
  await host.getByRole('button', { name: /重播大獎慶祝/ }).click()
  s = await authState(host)
  expect(s.grand.playId).toBe(play1 + 2)
  expect(issued(s)).toHaveLength(1)
  // 投影重新整理：慶祝畫面維持、獎項不變
  await pres.reload()
  await expect(pres.locator('.grand .amount')).toContainText('1,000')
  expect(issued(await authState(host))).toHaveLength(1)

  expect(errors).toEqual([])
})
