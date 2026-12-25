import { expect, test } from '@playwright/test'
import { goScene, openHost, resetStorage, shot } from './helpers'

/** A21：投影端 1280×720 九場景截圖（文字不得裁切） */
test('presenter scenes at 1280x720', async ({ context }) => {
  await resetStorage(context)
  const host = await openHost(context)
  const pres = await context.newPage()
  await pres.setViewportSize({ width: 1280, height: 720 })
  await pres.goto('/#/presenter?mode=rehearsal')
  await expect(pres.getByTestId('stage')).toBeVisible()
  for (const s of ['S01', 'S02', 'S03', 'S04', 'S05', 'S06', 'S07', 'S08', 'S09']) {
    await goScene(host, s)
    if (s === 'S02') await host.getByRole('button', { name: '跳到定格' }).click()
    if (s === 'S05') await host.locator('.qlist button', { hasText: 'N06' }).click() // 七字題
    if (s === 'S06') await host.locator('.qlist button', { hasText: 'Q18' }).click() // 最長題
    if (s === 'S07') await host.getByRole('button', { name: /5 開放領取/ }).click()
    await pres.bringToFront()
    await pres.waitForTimeout(1_600)
    // 舞台縮放後必須完整落在視窗內
    const box = await pres.getByTestId('stage').boundingBox()
    expect(box!.width).toBeLessThanOrEqual(1281)
    expect(box!.height).toBeLessThanOrEqual(721)
    await shot(pres, `P720-${s}`)
  }
})
