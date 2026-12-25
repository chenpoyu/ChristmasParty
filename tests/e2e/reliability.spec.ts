import { expect, test } from '@playwright/test'
import { blockExternal, confirmDialog, expectWriter, goScene, openHost, openPresenter, resetStorage, shot } from './helpers'

test.describe('reliability', () => {
  test.beforeEach(async ({ context }) => {
    await resetStorage(context)
  })

  test('presenter opened late and reopened shows the same state', async ({ context }) => {
    const host = await openHost(context)
    await expectWriter(host)
    await goScene(host, 'S04')
    await host.keyboard.press('Space')
    await host.waitForTimeout(2_800)
    const hostLast = (await host.locator('.last b').textContent())?.trim()
    const pres = await openPresenter(context)
    await expect(pres.locator('.grid span.hit')).toHaveCount(1)
    await expect(pres.locator('.grid span.last')).toHaveText(hostLast!)
    await pres.close()
    const pres2 = await openPresenter(context)
    await expect(pres2.locator('.grid span.last')).toHaveText(hostLast!)
  })

  test('refresh during a draw animation does not change the number', async ({ context }) => {
    const host = await openHost(context)
    const pres = await openPresenter(context)
    await goScene(host, 'S04')
    await host.keyboard.press('Space')
    await pres.waitForTimeout(300)
    const pending = await pres.evaluate(() => JSON.parse(localStorage.getItem('xmas26:rehearsal:pub')!))
    const n = (pending.data ?? pending).bingo?.pending?.number
    expect(typeof n).toBe('number')
    await pres.reload()
    await expect(pres.locator('.grid span.last')).toHaveText(String(n), { timeout: 8_000 })
    // Host 重新整理也不改變
    await host.reload()
    await expect(host.locator('.last b')).toHaveText(String(n))
  })

  test('rapid Space presses draw only one ball per animation', async ({ context }) => {
    const host = await openHost(context)
    await goScene(host, 'S04')
    for (let i = 0; i < 12; i++) await host.keyboard.press('Space')
    await host.waitForTimeout(2_800)
    await expect(host.locator('.board span.hit')).toHaveCount(1)
    // 快速模式仍一次一球
    await host.getByRole('button', { name: /快速抽號/ }).click()
    for (let i = 0; i < 8; i++) await host.keyboard.press('Space')
    await host.waitForTimeout(1_400)
    await expect(host.locator('.board span.hit')).toHaveCount(2)
  })

  test('second host is read-only until takeover; old host cannot write after takeover', async ({ context }) => {
    const a = await openHost(context)
    await expectWriter(a)
    const b = await openHost(context)
    await expect(b.locator('.status .pill').first()).toHaveText('唯讀')
    await b.locator('.rail button', { hasText: 'S03' }).click()
    await expect(a.locator('.center h2')).toContainText('S01')
    await b.getByRole('button', { name: '接管控制' }).click()
    await expectWriter(b)
    await expect(a.locator('.status .pill').first()).toHaveText('唯讀', { timeout: 8_000 })
    await a.locator('.rail button', { hasText: 'S04' }).click()
    await b.waitForTimeout(800)
    await expect(b.locator('.center h2')).not.toContainText('S04')
    await goScene(b, 'S03')
    await expect(a.locator('.center h2')).toContainText('S03', { timeout: 8_000 })
  })

  test('emergency stop freezes presenter and blocks drawing; works with the on-screen button', async ({ context }) => {
    const host = await openHost(context)
    const pres = await openPresenter(context)
    await goScene(host, 'S04')
    await host.locator('.estop').click()
    await expect(host.locator('.stopbar')).toBeVisible()
    await expect(pres.locator('.stage.frozen')).toHaveCount(1)
    await host.keyboard.press('Space')
    await host.waitForTimeout(500)
    await expect(host.locator('.board span.hit')).toHaveCount(0)
    await shot(host, 'H-emergency-1920')
    await host.locator('.estop').click()
    await expect(pres.locator('.stage.frozen')).toHaveCount(0)
  })

  test('live and rehearsal are isolated; rehearsal reset needs no typing, live reset needs the phrase', async ({ context }) => {
    const r = await openHost(context, 'rehearsal')
    await goScene(r, 'S04')
    const l = await openHost(context, 'live')
    await expect(l.locator('.center h2')).toContainText('S01')
    expect(await l.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('xmas26:live:')).length)).toBeGreaterThan(0)
    await l.getByRole('button', { name: /維護/ }).click()
    await l.getByRole('button', { name: /重設/ }).first().click()
    const ok = l.locator('.dlg .btns button').last()
    await expect(ok).toBeDisabled()
    await l.locator('.dlg .btns button').first().click()
    await expect(r.locator('.center h2')).toContainText('S04')
  })

  test('presenter stays in sync after resync from host maintenance', async ({ context }) => {
    const host = await openHost(context)
    const pres = await openPresenter(context)
    await goScene(host, 'S03')
    await pres.evaluate(() => localStorage.removeItem('xmas26:rehearsal:pub'))
    await host.getByRole('button', { name: /維護/ }).click()
    await host.getByRole('button', { name: /重送投影/ }).click()
    await expect(pres.locator('.s01')).toHaveCount(0)
    await expect(pres.locator('text=聖誕暖心午宴')).toBeVisible()
  })

  test('offline: no request leaves the machine', async ({ context }) => {
    const external: string[] = []
    await blockExternal(context, external)
    const host = await openHost(context)
    const pres = await openPresenter(context)
    for (const s of ['S02', 'S03', 'S04', 'S05', 'S06', 'S07', 'S08', 'S09']) await goScene(host, s)
    await pres.waitForTimeout(1_000)
    expect(external).toEqual([])
  })
})

test('host makeup lottery with confirmation and idempotent awards', async ({ context }) => {
  await resetStorage(context)
  const host = await openHost(context)
  const pres = await openPresenter(context)
  // Gate 2.1：S05、S06 未結算前名額保留，先以 0 人結算釋出
  for (const sc of ['S05', 'S06']) {
    await goScene(host, sc)
    await host.getByTestId('settle').click()
    await confirmDialog(host)
    await host.getByTestId('confirm-awards').click()
    await confirmDialog(host)
  }
  await host.getByRole('button', { name: /開啟加碼模式/ }).click()
  await confirmDialog(host)
  await host.getByRole('button', { name: /加碼抽籤/ }).click()
  await confirmDialog(host, { input: '甲\n乙\n丙\n丁\n戊' })
  await confirmDialog(host, { input: '2' })
  await expect(pres.locator('.lot-overlay')).toBeVisible()
  await pres.waitForTimeout(4_600)
  const w = await pres.locator('.cand.win b').allTextContents()
  expect(w).toHaveLength(2)
  await host.getByRole('button', { name: /確認並登記得主/ }).click()
  await confirmDialog(host)
  await expect(host.locator('.stats')).toContainText('2 / 9')
  // 再次確認同一抽籤不會重複發放
  await expect(host.getByRole('button', { name: /確認並登記得主/ })).toHaveCount(0)
})
