import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { authState, blockExternal, collectErrors, confirmDialog, expectWriter, goScene, openHost, openPresenter, pubRaw, resetStorage } from './helpers'

/**
 * Gate 3 E2E：主持人控制台響應式、提示與橫幅、同分決勝顯示、現場操作（15 人）、正式場空白、恢復與備援。
 * 截圖輸出 docs/gate3/screenshots（不覆蓋 Gate 1／2／2.1 證據）。
 */
const SHOTS = path.resolve(process.env.XMAS3_SHOTS ?? 'docs/gate3/screenshots')
const OUT = path.resolve(process.env.XMAS3_OUT ?? 'docs/gate3/test-results')
fs.mkdirSync(SHOTS, { recursive: true })
fs.mkdirSync(OUT, { recursive: true })
const issued = (s: any) => s.awards.filter((a: any) => a.status === 'issued')
const VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
  { width: 1280, height: 720 },
]

async function snap(p: Page, name: string) {
  await p.bringToFront()
  await p.waitForTimeout(250)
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
async function addRoster(host: Page, names: string[]) {
  for (const n of names) {
    await host.getByTestId('roster-input').fill(n)
    await host.getByTestId('roster-input').press('Enter')
  }
}

/** 主持人控制台：操作區夠寬、主要按鈕不逐字換行、不超出面板 */
async function checkHostLayout(host: Page, label: string) {
  const r = await host.evaluate(() => {
    const panel = document.querySelector('.panel.qa')!.getBoundingClientRect()
    const cur = document.querySelector('.qa .current')!.getBoundingClientRect()
    const settle = document.querySelector('.qa .settle')!.getBoundingClientRect()
    const btns = [...document.querySelectorAll<HTMLButtonElement>('.qa .current button:not(.person), .qa .settle button')].filter((b) => b.offsetParent)
    const bad = btns
      .map((b) => {
        const rc = b.getBoundingClientRect()
        const cs = getComputedStyle(b)
        const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3
        const content = rc.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - parseFloat(cs.borderTopWidth) * 2
        return { t: b.textContent!.trim(), lines: Math.round(content / lh), overflow: b.scrollWidth > b.clientWidth + 1, outside: rc.right > panel.right + 1 }
      })
      .filter((x) => x.lines > 1 || x.overflow || x.outside)
    const fs = parseFloat(getComputedStyle(document.querySelector('.qa .current button:not(.person)')!).fontSize)
    return { curW: cur.width, settleW: settle.width, bad, fs }
  })
  expect(r.bad, label).toEqual([])
  expect(r.curW, label).toBeGreaterThan(440)
  expect(r.settleW, label).toBeGreaterThan(400)
  expect(r.fs, label).toBeGreaterThanOrEqual(14) // 不以全面縮小字體塞入
  return r
}
async function hostAt(host: Page, state: string, layout: Record<string, unknown>, focus = '.qa .current') {
  for (const vp of VIEWPORTS) {
    await host.setViewportSize(vp)
    await host.waitForTimeout(250)
    await host.locator(focus).first().evaluate((el) => el.scrollIntoView({ block: 'start' }))
    layout[`${state}@${vp.width}`] = await checkHostLayout(host, `${state}@${vp.width}`)
    await snap(host, `H-${state}-${vp.width}`)
  }
  await host.setViewportSize({ width: 1920, height: 1080 })
}
async function presenter720(ctx: BrowserContext) {
  const p = await ctx.newPage()
  await p.setViewportSize({ width: 1280, height: 720 })
  await p.goto('/#/presenter?mode=rehearsal')
  await expect(p.getByTestId('stage')).toBeVisible()
  return p
}

test.describe.configure({ mode: 'serial' })

test('Host 響應式（1920／1366／1280）＋ 提示與橫幅 ＋ 同分決勝顯示：S05 出題、答題、結算、決勝、發獎', async ({ context }) => {
  test.setTimeout(300_000)
  const external: string[] = []
  const errors: string[] = []
  await blockExternal(context, external)
  await resetStorage(context)
  const host = await openHost(context)
  await expectWriter(host)
  const pres = await openPresenter(context)
  const p720 = await presenter720(context)
  collectErrors(host, errors)
  collectErrors(pres, errors)
  const layout: Record<string, unknown> = {}
  await goScene(host, 'S05')
  await addRoster(host, ['測試甲', '測試乙', '測試丙', '測試丁'])

  // 出題（已選同仁）
  await pickQ(host, 'M01')
  await person(host, '測試甲')
  await hostAt(host, 'S05-question', layout)
  await host.getByTestId('judge-right').click()
  await pickQ(host, 'S01')
  await right(host, '測試乙')
  await pickQ(host, 'N01')
  await right(host, '測試丙')

  // 2.2：七字題同時顯示故事＋追加提示 → 答對後橫幅出現、提示收起，不重疊
  await pickQ(host, 'N05')
  await host.getByRole('button', { name: '顯示故事提示' }).click()
  await host.getByRole('button', { name: '追加提示' }).click()
  await pres.waitForTimeout(1_500)
  await expect(pres.locator('.hints .hint')).toHaveCount(2)
  await right(host, '測試丁')
  for (const [p, tag] of [
    [pres, '1920'],
    [p720, '720'],
  ] as const) {
    await expect(p.locator('.banner.score')).toContainText('測試丁')
    await expect(p.locator('.hints')).toHaveCount(0)
    const banner = await p.locator('.banner.score').boundingBox()
    const tiles = await p.locator('.tiles').boundingBox()
    expect(overlap(banner!, tiles!)).toBe(false)
    await p.waitForTimeout(1_200)
    await snap(p, `P${tag === '720' ? '720' : ''}-S05-7char-scored-no-overlap`)
  }
  await hostAt(host, 'S05-answered', layout)
  await host.getByRole('button', { name: '揭曉答案' }).click()

  // 結算：甲 1、乙 1、丙 1、丁 3 → 丁確定；甲乙丙同 1 分爭 2 名額
  await host.getByTestId('settle').click()
  await confirmDialog(host)
  await expect(host.getByTestId('settle-pending')).toContainText('尚未寫入紅袋紀錄')
  await pres.waitForTimeout(1_800)
  await expect(pres.locator('.board-wrap .sub')).toContainText('待主持人確認')
  await expect(pres.locator('.board-wrap .tag.pend')).toHaveCount(1)
  await expect(pres.locator('.board-wrap .tag.win')).toHaveCount(0)
  await snap(pres, 'P-S05-settle-pending')
  await hostAt(host, 'S05-settle-pending', layout, '.qa .settle')

  // 決勝出題：排行榜自動收起、題目不被遮；顯示「同分決勝・不計主賽積分」
  await host.getByTestId('tiebreak-q').filter({ hasText: 'M04' }).click()
  await expect(pres.locator('.board-wrap')).toHaveCount(0)
  await expect(pres.locator('.chip.tb')).toHaveText('同分決勝・不計主賽積分')
  await expect(host.locator('.qa .current .card h3').first()).toContainText('同分決勝・不計主賽積分')
  await pres.waitForTimeout(1_200)
  await snap(pres, 'P-S05-tiebreak-question')
  await person(host, '測試甲')
  await hostAt(host, 'S05-tiebreak', layout)
  await host.getByTestId('judge-right').click()
  await expect(pres.getByTestId('tiebreak-banner')).toContainText('測試甲')
  await expect(pres.getByTestId('tiebreak-banner')).toContainText('取得得獎名額')
  expect(await pres.locator('.scene').innerText()).not.toContain('+0')
  await expect(host.locator('.qa .okbox').first()).toContainText('取得得獎名額')
  await pres.waitForTimeout(1_000)
  await snap(pres, 'P-S05-tiebreak-won')
  await host.getByTestId('tiebreak-q').filter({ hasText: 'N02' }).click()
  // 最長標頭（決勝＋熱搜分類＋難度）不得超出舞台右緣
  await pres.waitForTimeout(800)
  for (const p of [pres, p720]) {
    const stage = await p.getByTestId('stage').boundingBox()
    const chips = await p.locator('.scene-head .chip').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right))
    expect(Math.max(...chips)).toBeLessThanOrEqual(stage!.x + stage!.width)
  }
  await snap(pres, 'P-S05-tiebreak-longest-header')
  await right(host, '測試丙')
  await expect(host.getByTestId('confirm-awards')).toBeEnabled()
  // 發獎前 Host 明確標示「待確認」，確認後標示「已發獎・已寫入紅袋紀錄」
  await host.getByTestId('confirm-awards').click()
  await confirmDialog(host)
  await expect(host.getByTestId('settle-done')).toContainText('已寫入紅袋紀錄（3 份）')
  await expect(pres.locator('.board-wrap .tag.win')).toHaveCount(3)
  await expect(pres.locator('.board-wrap .sub')).toContainText('得主揭曉')
  await pres.waitForTimeout(2_500)
  await snap(pres, 'P-S05-final-awarded')
  await hostAt(host, 'S05-awarded', layout, '.qa .settle')
  // 已發獎後的決勝題畫面仍不出現「+0 分」
  expect(await pres.locator('.scene').innerText()).not.toContain('+0')

  // S06：鎖定選項狀態也要在三種寬度下可操作
  await goScene(host, 'S06')
  await pickQ(host, 'Q01')
  await person(host, '測試乙')
  await host.locator('.opts button', { hasText: /^A/ }).click()
  await hostAt(host, 'S06-locked', layout)
  await host.getByTestId('judge-wrong').click()
  await right(host, '測試丙')
  await host.getByRole('button', { name: '揭曉答案' }).click()
  await hostAt(host, 'S06-answered', layout)

  fs.writeFileSync(path.join(OUT, 'e2e-host-layout.json'), JSON.stringify(layout, null, 2))
  expect(external).toEqual([])
  expect(errors).toEqual([])
})

test('現場操作（15 人）：名冊上限、更名保留積分、多人同分最大顯示、更正、結算後防重複、抽籤決勝、加碼', async ({ context }) => {
  test.setTimeout(300_000)
  const external: string[] = []
  const errors: string[] = []
  await blockExternal(context, external)
  await resetStorage(context)
  const host = await openHost(context)
  const pres = await openPresenter(context)
  collectErrors(host, errors)
  collectErrors(pres, errors)
  await goScene(host, 'S06')
  const names = Array.from({ length: 15 }, (_, i) => `同仁${String(i + 1).padStart(2, '0')}`)
  await addRoster(host, names)
  await expect.poll(async () => (await authState(host)).roster.length).toBe(15)
  await expect(host.getByTestId('roster-input')).toBeDisabled()

  // 多人得分：同仁01–06 各 1 分（低難度題），同仁07、08 各 2 分；把 1 分備用題 Q02、Q13 加入正式
  await host.getByRole('button', { name: '調整' }).click()
  for (const q of ['Q02', 'Q13']) await host.locator('.qrow', { hasText: q }).getByRole('button', { name: '＋正式' }).click()
  await host.getByRole('button', { name: '完成' }).click()
  const plan: [string, string][] = [
    ['Q01', '同仁01'],
    ['Q07', '同仁02'],
    ['Q14', '同仁03'],
    ['Q08', '同仁04'],
    ['Q02', '同仁05'],
    ['Q13', '同仁06'],
    ['Q03', '同仁07'],
    ['Q09', '同仁08'],
  ]
  for (const [q, n] of plan) {
    await pickQ(host, q)
    await wrong(host, '同仁15') // 先有人答錯
    await right(host, n)
  }
  // 更名：積分跟著 participantId
  await host.locator('.pchip', { hasText: '同仁07' }).getByTitle('更名').click()
  await confirmDialog(host, { input: '小七' })
  await expect.poll(async () => JSON.stringify((await authState(host)).roster)).toContain('小七')
  await host.getByTestId('board-toggle').click()
  await pres.waitForTimeout(2_000)
  // 最大顯示：第 3 名（1 分）同分者全部列出 → 2 + 6 = 8 列；不列未得分者
  await expect(pres.locator('.board-wrap .row')).toHaveCount(8)
  await expect(pres.locator('.board-wrap')).toContainText('小七')
  expect(await pres.locator('.board-wrap').innerText()).not.toContain('同仁15')
  const bb = await pres.locator('.board-wrap .board').boundingBox()
  expect(bb!.y + bb!.height).toBeLessThanOrEqual(1080)
  await snap(pres, 'P-S06-board-max-8rows')
  await host.getByTestId('board-toggle').click()

  // 結算前更正：同仁06 那題誤判 → 更正（保留紀錄）→ 排行榜重算
  await host.locator('.att', { hasText: 'Q13 同仁06' }).getByRole('button', { name: '更正' }).click()
  await confirmDialog(host, { input: '誤點同仁（演練）' })
  await expect.poll(async () => (await authState(host)).attempts.filter((a: any) => a.voided).length).toBe(1)

  // 結算：小七、同仁08（2 分）確定；同仁01–05 同 1 分爭 1 名額 → 公平抽籤
  await host.getByTestId('settle').click()
  await confirmDialog(host)
  await host.getByRole('button', { name: '時間不足：公平抽籤' }).click()
  await confirmDialog(host)
  await pres.waitForTimeout(4_800)
  const w = await pres.locator('.cand.win b').allTextContents()
  expect(w).toHaveLength(1)
  await host.getByRole('button', { name: /確認並登記得主|確認抽籤/ }).click()
  await confirmDialog(host)
  await host.getByRole('button', { name: '關閉投影抽籤畫面' }).click().catch(() => {})
  await host.getByTestId('confirm-awards').click()
  await confirmDialog(host)
  await expect.poll(async () => issued(await authState(host)).length).toBe(3)
  expect(issued(await authState(host)).map((a: any) => a.playerLabel).sort()).toEqual(['同仁08', '小七', w[0]].sort())

  // 結算後防重複：再選題答對不計分、不能再確認發獎
  const before = (await authState(host)).attempts.length
  await pickQ(host, 'Q16')
  await person(host, '同仁10').catch(() => {})
  await host.getByTestId('judge-right').click({ timeout: 2_000 }).catch(() => {})
  await host.waitForTimeout(400)
  const s1 = await authState(host)
  expect(s1.attempts.length).toBe(before)
  expect(s1.attempts.filter((a: any) => a.questionId === 'Q16' && a.kind === 'main')).toHaveLength(0)
  await expect(host.getByTestId('confirm-awards')).toHaveCount(0)
  expect(issued(s1)).toHaveLength(3)

  // S05 只有 1 人得分 → 剩 2 份；Bingo 未發 3 份 → 加碼可用 5 份
  await goScene(host, 'S05')
  await pickQ(host, 'M01')
  await right(host, '同仁09')
  await host.getByTestId('settle').click()
  await confirmDialog(host)
  await host.getByTestId('confirm-awards').click()
  await confirmDialog(host)
  await expect.poll(async () => issued(await authState(host)).length).toBe(4)
  await host.getByRole('button', { name: /開啟加碼模式/ }).click()
  await confirmDialog(host)
  await host.getByRole('button', { name: /加碼抽籤/ }).click()
  await confirmDialog(host, { input: names.slice(9, 14).join('\n') })
  await confirmDialog(host, { input: '5' })
  await expect(pres.locator('.lot-overlay')).toBeVisible()
  await pres.waitForTimeout(4_800)
  await host.getByRole('button', { name: /確認並登記得主/ }).click()
  await confirmDialog(host)
  await expect(host.locator('.stats')).toContainText('9 / 9')
  // 第 10 份一律拒絕
  await expect(host.getByRole('button', { name: /加碼抽籤/ })).toBeDisabled()
  const s2 = await authState(host)
  expect(issued(s2)).toHaveLength(9)
  fs.writeFileSync(
    path.join(OUT, 'e2e-field-15.json'),
    JSON.stringify({ roster: s2.roster.length, attempts: s2.attempts.length, voided: s2.attempts.filter((a: any) => a.voided).length, red: issued(s2).length, buckets: issued(s2).map((a: any) => a.bucket) }, null, 2),
  )
  expect(external).toEqual([])
  expect(errors).toEqual([])
})

test('正式場從空白開始，不帶入彩排資料；兩邊重新整理後各自保持', async ({ context }) => {
  await resetStorage(context)
  const reh = await openHost(context, 'rehearsal')
  await goScene(reh, 'S05')
  await reh.getByRole('button', { name: '填入測試名稱' }).click()
  await pickQ(reh, 'M01')
  await right(reh, '測試01')
  await reh.close()
  const live = await openHost(context, 'live')
  await expectWriter(live)
  const s = await authState(live, 'live')
  expect(s.mode).toBe('live')
  expect(s.scene).toBe('S01')
  expect(s.roster).toEqual([])
  expect(s.attempts).toEqual([])
  expect(s.awards).toEqual([])
  expect(s.bingo.drawn).toEqual([])
  expect(s.schemaVersion).toBe(2)
  await expect(live.locator('.panel')).toContainText('尚未建立名冊')
  await expect(live.getByRole('button', { name: '填入測試名稱' })).toHaveCount(0) // 正式場不提供測試名稱
  await snap(live, 'H-live-blank-1920')
  await live.reload()
  expect((await authState(live, 'live')).roster).toEqual([])
  const reh2 = await openHost(context, 'rehearsal')
  await expect.poll(async () => (await authState(reh2, 'rehearsal')).attempts.length).toBe(1)
})

test('恢復與備援：Host／Presenter 重整與關閉重開、緊急停止與恢復、靜音、單螢幕模式', async ({ context }) => {
  test.setTimeout(180_000)
  const errors: string[] = []
  await resetStorage(context)
  let host = await openHost(context)
  let pres = await openPresenter(context)
  collectErrors(pres, errors)
  await goScene(host, 'S05')
  await host.getByRole('button', { name: '填入測試名稱' }).click()
  await pickQ(host, 'M01')
  await right(host, '測試01')
  await host.getByTestId('board-toggle').click()
  await expect(pres.locator('.board-wrap')).toBeVisible()
  const rev = (await authState(host)).revision

  // Host 重新整理：狀態與控制權保留
  await host.reload()
  await expectWriter(host)
  expect((await authState(host)).revision).toBe(rev)
  await expect(host.getByTestId('board')).toContainText('測試01')
  // Presenter 關閉後重開：同一題、同一排行榜
  await pres.close()
  pres = await openPresenter(context)
  collectErrors(pres, errors)
  await expect(pres.locator('.board-wrap')).toBeVisible()
  await expect(pres.locator('.banner.score')).toContainText('測試01')
  // Host 關閉後重開
  await host.close()
  host = await openHost(context)
  await expectWriter(host)
  expect((await authState(host)).attempts).toHaveLength(1)

  // 緊急停止（ESC）：投影凍結、計時暫停；分數與題目不清除；顯式恢復
  await host.keyboard.press('Escape')
  await expect.poll(async () => (await authState(host)).emergency.stopped).toBe(true)
  await expect(pres.locator('.stage.frozen')).toHaveCount(1)
  await snap(host, 'H-emergency-stopped-1920')
  const sStop = await authState(host)
  expect(sStop.attempts).toHaveLength(1)
  expect(sStop.qa.zhuyin.currentId).toBe('M01')
  await host.locator('.estop').click()
  await expect.poll(async () => (await authState(host)).emergency.stopped).toBe(false)

  // 靜音（M）
  const m0 = (await authState(host)).audio.muted
  await host.keyboard.press('m')
  await expect.poll(async () => (await authState(host)).audio.muted).toBe(!m0)
  expect(JSON.parse(await pubRaw(pres)).data.audio.muted).toBe(!m0)
  await host.keyboard.press('m')

  // 單螢幕模式（H）：Host 內嵌完整投影
  await host.keyboard.press('h')
  await expect(host.locator('.host.single')).toBeVisible()
  await host.waitForTimeout(1_500)
  await snap(host, 'H-single-screen-1920')
  await host.keyboard.press('h')
  await expect(host.locator('.host.single')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('Host 全場景 1280×720：任何按鈕都不逐字換行、不超出面板', async ({ context }) => {
  test.setTimeout(120_000)
  await resetStorage(context)
  const host = await openHost(context)
  await host.setViewportSize({ width: 1280, height: 720 })
  await goScene(host, 'S05')
  await host.getByRole('button', { name: '填入測試名稱' }).click()
  await pickQ(host, 'M01')
  await right(host, '測試01')
  await host.getByTestId('settle').click()
  await confirmDialog(host)
  await host.getByTestId('confirm-awards').click()
  await confirmDialog(host) // 產生發放紀錄，讓 ledger 的更名／撤銷按鈕出現
  const report: Record<string, unknown[]> = {}
  for (const sc of ['S01', 'S02', 'S03', 'S04', 'S05', 'S06', 'S07', 'S08', 'S09']) {
    await goScene(host, sc)
    await host.waitForTimeout(300)
    const bad = await host.evaluate(() =>
      [...document.querySelectorAll<HTMLButtonElement>('.host button')]
        .filter((b) => b.offsetParent && !b.closest('.preview, iframe'))
        .map((b) => {
          const rc = b.getBoundingClientRect()
          const t = b.innerText.trim()
          // 以每個字元的實際位置計算每一行的字數（不受 padding／min-height 影響）
          const rows = new Map<number, number>()
          const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT)
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (n.parentElement?.closest('kbd, small')) continue
            const s = n.textContent ?? ''
            for (let i = 0; i < s.length; i++) {
              if (/\s/.test(s[i])) continue
              const r = document.createRange()
              r.setStart(n, i)
              r.setEnd(n, i + 1)
              const top = Math.round(r.getBoundingClientRect().top / 4)
              rows.set(top, (rows.get(top) ?? 0) + 1)
            }
          }
          const lines = rows.size
          const minPerLine = Math.min(...rows.values())
          const panel = (b.closest('.panel, section, aside') ?? document.body).getBoundingClientRect()
          // 逐字換行：行數多但每行不到 3 個字；或內容溢出、超出所在面板
          return { t, lines, minPerLine, overflow: b.scrollWidth > b.clientWidth + 1, outside: rc.right > panel.right + 1 }
        })
        // 逐字換行：任一行只剩 1 個字，或超過 2 行
        .filter((x) => x.t && ((x.lines > 1 && x.minPerLine <= 1) || x.lines > 2 || x.overflow || x.outside)),
    )
    if (bad.length) report[sc] = bad
    await snap(host, `H-all-${sc}-1280`)
  }
  fs.writeFileSync(path.join(OUT, 'e2e-host-buttons-1280.json'), JSON.stringify(report, null, 2))
  expect(report).toEqual({})
})
