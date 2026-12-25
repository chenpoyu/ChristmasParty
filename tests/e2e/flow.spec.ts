import { expect, test } from '@playwright/test'
import { blockExternal, cards, confirmDialog, expectWriter, goScene, openHost, openPresenter, pubRaw, resetStorage, shot } from './helpers'

/**
 * 完整活動流程（彩排模式）：九個場景 + 公平抽籤 + 發獎 + 綠袋 + 千元大獎。
 * 每一步同時截下投影畫面（1920×1080），Host 另截 1920×1080 與 1280×720。
 */
test('full event flow with screenshots', async ({ context }) => {
  test.setTimeout(240_000)
  const external: string[] = []
  await blockExternal(context, external)
  await resetStorage(context)
  const host = await openHost(context)
  await expectWriter(host)
  const pres = await openPresenter(context)

  // S01 待機
  await expect(pres.locator('.s01 .title')).toBeVisible()
  await pres.waitForTimeout(1_800)
  await shot(pres, 'P-S01-standby')
  await shot(host, 'H-S01-1920')

  // S02 開場：播放 → 標題段落 → 定格
  await goScene(host, 'S02')
  await host.keyboard.press('Space')
  await pres.waitForTimeout(9_000)
  await shot(pres, 'P-S02-opening-09s-tree')
  await pres.waitForTimeout(7_800)
  await shot(pres, 'P-S02-opening-17s-title')
  await pres.waitForTimeout(4_000)
  await shot(pres, 'P-S02-opening-end')
  await expect(host.locator('.center')).toContainText('已定格主視覺')

  // S03 午宴＋計時
  await goScene(host, 'S03')
  await pres.waitForTimeout(800)
  await shot(pres, 'P-S03-dining')

  // S04 Bingo：抽 3 球（Space）＋手動登錄 4 張卡第一列 → 4 人同輪 BINGO → 公平抽籤
  await goScene(host, 'S04')
  for (let i = 0; i < 3; i++) {
    await host.keyboard.press('Space')
    await host.waitForTimeout(2_600)
  }
  await shot(pres, 'P-S04-bingo-drawn')
  const drawn = new Set(
    (await host.locator('.board span.hit').allTextContents()).map((t) => Number(t.trim())),
  )
  expect(drawn.size).toBe(3)
  const four = cards().slice(0, 4)
  const need = [...new Set(four.flatMap((c) => c.grid[0]))].filter((n) => !drawn.has(n))
  for (const n of need) {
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
  await shot(host, 'H-S04-bingo-checks-1920')
  await host.getByRole('button', { name: /公平抽籤（4 取 3）/ }).click()
  await confirmDialog(host)
  await expect(pres.locator('.lot-overlay')).toBeVisible()
  await pres.waitForTimeout(1_500)
  await shot(pres, 'P-S04-lottery-spinning')
  await pres.waitForTimeout(3_500)
  const winners1 = (await pres.locator('.cand.win b').allTextContents()).sort()
  expect(winners1).toHaveLength(3)
  await shot(pres, 'P-S04-lottery-result')
  // 重新整理投影：結果不得改變
  await pres.reload()
  await expect(pres.locator('.lot-overlay')).toBeVisible()
  const winners2 = (await pres.locator('.cand.win b').allTextContents()).sort()
  expect(winners2).toEqual(winners1)
  await host.getByRole('button', { name: /確認並登記得主/ }).click()
  await confirmDialog(host)
  await expect(host.locator('.right')).toContainText('S04')
  await host.getByRole('button', { name: '關閉投影抽籤畫面' }).click()
  await expect(pres.locator('.lot-overlay')).toBeHidden()
  await shot(host, 'H-S04-1920')
  await host.setViewportSize({ width: 1280, height: 720 })
  await shot(host, 'H-S04-1280')
  await host.setViewportSize({ width: 1920, height: 1080 })

  // S05 注音（Gate 2.1 積分制）：出題時投影不得含答案 → 選同仁答對 → 揭曉（得分橫幅，不發紅袋）
  await goScene(host, 'S05')
  await host.getByRole('button', { name: '填入測試名稱' }).click()
  await host.locator('.qlist button', { hasText: 'M01' }).click()
  await expect(pres.locator('.tile')).toHaveCount(4)
  expect(await pubRaw(pres)).not.toContain('小鬼當家')
  await host.getByRole('button', { name: '顯示故事提示' }).click()
  await pres.waitForTimeout(1_500)
  await shot(pres, 'P-S05-zhuyin-question')
  await host.getByTestId('people').getByRole('button', { name: /^測試01/ }).click()
  await host.getByTestId('judge-right').click()
  await host.getByRole('button', { name: '揭曉答案' }).click()
  await pres.waitForTimeout(1_800)
  expect(await pubRaw(pres)).toContain('小鬼當家')
  await expect(pres.locator('.banner')).toContainText('測試01')
  await shot(pres, 'P-S05-zhuyin-revealed')
  await shot(host, 'H-S05-1920')

  // S06 搶答：鎖定 B（錯）→ 揭曉
  await goScene(host, 'S06')
  await pres.waitForTimeout(900)
  await host.locator('.qlist button', { hasText: 'Q01' }).click()
  await expect(pres.locator('.opt')).toHaveCount(4)
  await pres.waitForTimeout(1_300)
  await host.getByTestId('people').getByRole('button', { name: /^測試02/ }).click()
  await host.locator('.opts button', { hasText: /^A/ }).click() // Q01 正解為 B：鎖定 A 判定答錯
  await pres.waitForTimeout(600)
  await shot(pres, 'P-S06-quiz-locked')
  await host.getByTestId('judge-wrong').click()
  await host.getByRole('button', { name: '揭曉答案' }).click()
  await pres.waitForTimeout(1_000)
  await expect(pres.locator('.opt.correct')).toHaveCount(1)
  await expect(pres.getByTestId('judge-flash')).toHaveCount(0) // 9.2：揭曉後不得殘留「答錯，換人搶！」
  await shot(pres, 'P-S06-quiz-revealed')
  await shot(host, 'H-S06-1920')

  // S07 隱藏任務：揭曉前不可出現座號
  await goScene(host, 'S07')
  await pres.waitForTimeout(900)
  await shot(pres, 'P-S07-1-dark')
  await host.getByRole('button', { name: /2 懸念/ }).click()
  await pres.waitForTimeout(2_500)
  await shot(pres, 'P-S07-2-suspense')
  await host.getByRole('button', { name: /3 聖誕老人登場/ }).click()
  await pres.waitForTimeout(2_200)
  await shot(pres, 'P-S07-3-santa')
  expect(await pres.locator('.seat').count()).toBe(0)
  await host.getByRole('button', { name: /4 請看椅子底下/ }).click()
  await host.getByRole('button', { name: /5 開放領取/ }).click()
  for (const seat of ['01', '02', '03', '04', '05', '06']) {
    await host.locator('.seat .num', { hasText: seat }).click()
    await confirmDialog(host)
  }
  await expect(pres.locator('.seat.ok')).toHaveCount(6)
  await shot(pres, 'P-S07-5-claiming')
  await shot(host, 'H-S07-1920')

  // S08 福袋大揭曉＋千元大獎（得主需先在 Host 確認）
  await goScene(host, 'S08')
  await pres.waitForTimeout(900)
  await shot(pres, 'P-S08-1-intro')
  await host.getByRole('button', { name: /2 綠袋 3-2-1/ }).click()
  await pres.waitForTimeout(600)
  await shot(pres, 'P-S08-2-countdown')
  await host.getByRole('button', { name: /5 紅袋打開/ }).click()
  await pres.waitForTimeout(1_500)
  await shot(pres, 'P-S08-3-red-open')
  await host.getByRole('button', { name: /6 誰拿到千元/ }).click()
  expect(await pubRaw(pres)).not.toMatch(/"amountTwd"|displayName/)
  await host.locator('.center select').selectOption({ index: 1 })
  await host.getByRole('button', { name: '確認得主…' }).click()
  await confirmDialog(host)
  expect(await pubRaw(pres)).not.toContain('amountTwd')
  await host.getByRole('button', { name: /播放千元大獎慶祝/ }).click()
  await expect(pres.locator('.grand .amount')).toContainText('1,000')
  await pres.waitForTimeout(3_600)
  await shot(pres, 'P-S08-4-grand')
  await shot(host, 'H-S08-1920')

  // S09 閉幕＋合照模式
  await goScene(host, 'S09')
  await pres.waitForTimeout(800)
  await shot(pres, 'P-S09-closing')
  await host.getByRole('button', { name: /合照/ }).first().click()
  await pres.waitForTimeout(600)
  await shot(pres, 'P-S09-photo')
  await shot(host, 'H-S09-1920')

  // 紅袋總數（Gate 2.1）：3（Bingo）；注音／搶答未結算不發紅袋；全場上限 9
  await expect(host.locator('.stats')).toContainText('3 / 9')
  expect(external, `外部請求：${external.join(', ')}`).toEqual([])
})
