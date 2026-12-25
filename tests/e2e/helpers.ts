import { expect, type BrowserContext, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

export const SHOTS = path.resolve(process.env.XMAS_SHOTS ?? 'docs/gate1/screenshots')
fs.mkdirSync(SHOTS, { recursive: true })

export type Mode = 'live' | 'rehearsal'

/** 封鎖所有非本機請求並記錄（離線驗證） */
export async function blockExternal(ctx: BrowserContext, log: string[]) {
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url())
    if (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.protocol === 'data:' || u.protocol === 'blob:') return route.continue()
    log.push(route.request().url())
    return route.abort()
  })
}

export async function resetStorage(ctx: BrowserContext) {
  const p = await ctx.newPage()
  await p.goto('/#/')
  await p.evaluate(() => localStorage.clear())
  await p.close()
}

export async function openHost(ctx: BrowserContext, mode: Mode = 'rehearsal', viewport = { width: 1920, height: 1080 }) {
  const p = await ctx.newPage()
  await p.setViewportSize(viewport)
  await p.goto(`/#/host?mode=${mode}`)
  await expect(p.locator('.host')).toBeVisible()
  return p
}

export async function openPresenter(ctx: BrowserContext, mode: Mode = 'rehearsal') {
  const p = await ctx.newPage()
  await p.goto(`/#/presenter?mode=${mode}`)
  await expect(p.getByTestId('stage')).toBeVisible()
  return p
}

export async function expectWriter(host: Page) {
  await expect(host.locator('.status .pill').first()).toHaveText('控制中')
}

/** 完成 Host 確認對話框：填入文字、勾選全部確認項目，按確認 */
export async function confirmDialog(host: Page, opts: { input?: string; requireText?: string } = {}) {
  const dlg = host.locator('.dlg')
  await expect(dlg).toBeVisible()
  const fields = dlg.locator('.field input, .field textarea')
  if (opts.input !== undefined) await fields.first().fill(opts.input)
  if (opts.requireText !== undefined) await fields.last().fill(opts.requireText)
  const checks = dlg.locator('input[type=checkbox]')
  for (let i = 0; i < (await checks.count()); i++) await checks.nth(i).check()
  const title = await dlg.locator('h3, h2, .title').first().textContent().catch(() => null)
  await dlg.locator('.btns button').last().click()
  // 對話框關閉，或接著開啟下一個不同標題的對話框（連續對話）
  await expect
    .poll(async () => (await dlg.count()) === 0 || (await dlg.locator('h3, h2, .title').first().textContent().catch(() => null)) !== title)
    .toBe(true)
}

export async function goScene(host: Page, id: string) {
  await host.locator('.rail button', { hasText: id }).click()
  await expect(host.locator('.center h2')).toContainText(id)
}

export async function shot(p: Page, name: string) {
  await p.waitForTimeout(150)
  await p.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}

/** 讀取投影端目前收到的公開快照 revision（從投影端 localStorage，與畫面同源） */
export async function pubRaw(p: Page, mode: Mode = 'rehearsal') {
  return p.evaluate((m) => localStorage.getItem(`xmas26:${m}:pub`) ?? '', mode)
}

export function cards(): { cardId: string; grid: number[][] }[] {
  return JSON.parse(fs.readFileSync(path.resolve('config/bingo-cards.json'), 'utf-8')).cards
}

/** 讀取 Host 端權威狀態（localStorage envelope.data） */
export async function authState(p: Page, mode: Mode = 'rehearsal') {
  return p.evaluate((m) => {
    const raw = localStorage.getItem(`xmas26:${m}:auth`)
    return raw ? JSON.parse(raw).data : null
  }, mode)
}

/** 收集頁面錯誤（pageerror 與 console.error） */
export function collectErrors(p: Page, sink: string[]) {
  p.on('pageerror', (e) => sink.push(`[pageerror] ${e.message}`))
  p.on('response', (r) => {
    if (r.status() >= 400) sink.push(`[http ${r.status()}] ${r.url()}`)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') sink.push(`[console] ${m.text()}`)
  })
}
