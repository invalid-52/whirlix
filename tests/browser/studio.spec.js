import { test, expect } from '@playwright/test'

const modes = ['Spin Studio', 'Decision Duel', 'Decision Matrix', 'Group Picker', 'Choice Cards', 'Quick Playground']

async function navigate(page, name) {
  const menu = page.getByRole('button', { name: 'Toggle navigation menu' })
  if (await menu.isVisible()) await menu.click()
  await page.locator('nav:visible').getByRole('button', { name: new RegExp('^'+name+'(?:\\s|$)') }).click()
}

for (const width of [320, 360, 390, 768, 1024, 1440, 1920]) {
  test(`workspaces fit at ${width}px`, async ({ page }, info) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()) })
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 })
    await page.goto('./')
    async function check(name) {
      await expect(page.locator('main')).not.toContainText('Loading workspace')
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name + ": " + await page.locator("body *:not(svg *)").evaluateAll((els) => els.filter(el => el.getBoundingClientRect().right > innerWidth + 2 && !el.closest(".mode-selector,.ambient-backdrop,.matrix-table-wrap")).slice(-24).map(el => el.className).join(", "))).toBeLessThanOrEqual(width)
      if (width === 390 || width === 1440) await page.screenshot({ path: info.outputPath(name + '.png') })
    }
    for (const name of modes) {
      await page.getByRole('tab', { name, exact: true }).click()
      await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true')
      await check(name)
    }
    for (const name of ['Collections', 'History', 'Settings']) {
      await navigate(page, name)
      await expect(page.locator('main h1')).toBeVisible()
      await check(name)
      if (name === 'History') {
        await page.getByRole('tab', { name: /Analytics/i }).click()
        await check('Analytics')
      }
    }
    expect(errors).toEqual([])
  })
}

test('offline cold reload opens an unvisited workspace and preserves other caches', async ({ page, context }) => {
  await page.addInitScript(() => { caches.open('unrelated-app') })
  await page.goto('./')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('tab', { name: 'Decision Duel' }).click()
  await expect(page.getByText('Find what wins.')).toBeVisible()
  expect(await page.evaluate(() => caches.has('unrelated-app'))).toBe(true)
})

test('rapid spin records one outcome and survives reload', async ({ page }) => {
  await page.goto('./')
  await page.locator('.btn-spin-primary').evaluate((button) => { button.click(); button.click() })
  const result = page.locator('.result-spotlight-value')
  await expect(result).toBeVisible()
  const label = (await result.textContent()).trim()
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('whirlix:studio-v1'))?.history.length)).toBe(1)
  await page.reload()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('whirlix:studio-v1')).history[0].resultText)).toBe(label)
})

test('all playground utilities and Choice Cards produce journal entries', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('tab', { name: 'Choice Cards' }).click()
  await page.locator('.mode-stage-card .btn-primary-lg').click()
  await page.getByRole('tab', { name: 'Quick Playground' }).click()
  for (const name of ['Coin Flip', 'Dice Roller', 'Yes / No', 'Random Number', 'List Shuffler', 'Quick Pick']) {
    await page.getByRole('tab', { name, exact: true }).click()
    await page.locator('section[aria-label="Quick Playground utilities"] .btn-primary-lg').click()
  }
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('whirlix:studio-v1'))?.history.length)).toBe(7)
})

test('duel finishes and exports a six-entrant bracket', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('tab', { name: 'Decision Duel' }).click()
  await page.getByRole('button', { name: /Start Decision Duel/ }).click()
  for (let i = 0; i < 5; i++) await page.locator('.duel-choice-card.is-left').click()
  await expect(page.locator('.duel-winner-title')).toBeVisible()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Bracket JSON' }).click()
  expect((await downloading).suggestedFilename()).toBe('whirlix-duel-bracket.json')
})

test('changing the final duel choice updates one journal record', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('tab', { name: 'Decision Duel' }).click()
  await page.getByRole('button', { name: /Start Decision Duel/ }).click()
  for (let i = 0; i < 5; i++) await page.locator('.duel-choice-card.is-left').click()
  const first = await page.locator('.duel-winner-title').innerText()
  await page.getByRole('button', { name: 'Undo final choice' }).click()
  await page.locator('.duel-choice-card.is-right').click()
  const second = await page.locator('.duel-winner-title').innerText()
  expect(second).not.toBe(first)
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('whirlix:studio-v1'))?.history.map(r => r.resultText))).toEqual([second])
})

test('single-column CSV imports its labels and skips the header', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Import / Bulk' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'choices.csv', mimeType: 'text/csv', buffer: Buffer.from('text\nOslo\nTokyo\n'),
  })
  await dialog.getByRole('button', { name: 'Add 2 choices' }).click()
  await expect(page.getByRole('button', { name: 'Disable Oslo' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Disable Tokyo' })).toBeVisible()
})

test('matrix sensitivity, ranking and group allocation work from the UI', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('tab', { name: 'Decision Matrix' }).click()
  await page.locator('.matrix-score-input').first().fill('100')
  await expect(page.locator('.matrix-rank-row.is-leader')).toHaveCount(1)
  await page.getByRole('button', { name: 'Equal weights' }).click()
  await page.getByRole('button', { name: 'Discard draft' }).click()
  await page.getByRole('button', { name: 'Save Comparison to Journal' }).click()
  await page.getByRole('tab', { name: 'Group Picker' }).click()
  await page.getByLabel('Team count', { exact: true }).fill('1')
  await page.getByRole('button', { name: 'Generate Teams' }).click()
  await expect(page.locator('.team-card')).toHaveCount(1)
  await expect(page.locator('.team-member-item')).toHaveCount(6)
})

test('theme applies, persists, and restores its defaults', async ({ page }) => {
  await page.goto('./')
  await navigate(page, 'Settings')
  await page.locator('.theme-tile-select-btn').filter({ hasText: 'Paper' }).click()
  await page.getByRole('button', { name: 'Apply changes' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper')
  await navigate(page, 'Settings')
  await page.getByRole('button', { name: 'Restore built-in defaults' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'kinetic-orbit')
  await expect(page.getByRole('button', { name: 'Apply changes' })).toHaveCount(0)
})

test('presentation exports local PNG and SVG cards', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Open Presentation & Share Studio' }).click()
  const dialog = page.getByRole('dialog')
  for (const type of ['PNG', 'SVG']) {
    const downloading = page.waitForEvent('download')
    await dialog.getByRole('button', { name: type + ' Card' }).click()
    expect((await downloading).suggestedFilename()).toBe('whirlix-decision-card.' + type.toLowerCase())
  }
})
