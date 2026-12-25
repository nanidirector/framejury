import { chromium } from 'playwright'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import express from 'express'
import { openStore } from '../server/store.js'
import { appFor } from '../server/app.js'
import { mkdir } from 'node:fs/promises'
const pages = process.argv.includes('--pages')
const db = await openStore({ SQLITE_PATH: ':memory:' })
const app = pages ? express() : appFor(db, {})
app.use(express.static('dist'))
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
const page = await browser.newPage({ viewport: { width: 1440, height: 1040 } })
const errors = []
page.on('pageerror', (e) => {
  console.error(e)
  errors.push(e)
})
page.setDefaultTimeout(5000)
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const fit = async () =>
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
try {
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.locator('h1').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.locator('.screen img').evaluate((i) => i.decode())
  await fit()
  if (process.env.DOCS_SHOTS) await page.screenshot({ path: 'docs/workspace.png', fullPage: true })
  await click('Split')
  const slider = page.getByRole('slider')
  await slider.focus()
  await page.keyboard.press('ArrowRight')
  assert.equal(await slider.inputValue(), '51')
  await click('Council')
  await page.getByText('Scores by judge').waitFor()
  await click('History')
  await click('Overview')
  for (const width of [390, 320, 720, 1050, 1280]) {
    await page.setViewportSize({ width, height: 860 })
    await fit()
    if (width === 390 && process.env.DOCS_SHOTS)
      await page.screenshot({ path: 'docs/mobile.png', fullPage: true })
  }
  await click('New review')
  if (!pages) {
    await click('Create a new account')
    await page.getByLabel('Email', { exact: true }).fill('tester@example.test')
    await page.getByLabel('Password', { exact: true }).fill('example-only-87654')
    await click('Create account')
    await page.locator('dialog').waitFor({ state: 'hidden' })
    await click('New review')
  }
  await click('Single review')
  await page.getByLabel('Review name').fill('One pass')
  await page.getByLabel('Goal and audience').fill('Make the monthly cost visible.')
  await page.locator('input[type=file]').setInputFiles('client/assets/checkout-3.png')
  await click('Create review')
  await click('Get packet & reply')
  const dl = page.waitForEvent('download')
  await click('Download private packet')
  assert.match((await dl).suggestedFilename(), /\.zip$/)
  await page
    .getByLabel('Or paste their JSON')
    .fill(
      JSON.stringify({
        scores: { Clarity: 9, Hierarchy: 9, Trust: 8, Contrast: 9, overall: 9 },
        findings: [],
        verdict: 'Clear action.',
      }),
    )
  await click('Save reply')
  await page.locator('.judge p').filter({ hasText: 'Clear action.' }).waitFor()
  await page.reload()
  await page.locator('.judge p').filter({ hasText: 'Clear action.' }).waitFor()
  await click('Export report')
  const report = page.waitForEvent('download')
  await click('Markdown report')
  assert.equal((await report).suggestedFilename(), 'review.md')
  await page.keyboard.press('Escape')
  await click('Delete review')
  await click('Delete permanently')
  await page.getByRole('heading', { name: 'Studio checkout' }).waitFor()
  // Exercise both baseline passes, randomized comparison and behavior gates.
  await click('New review')
  await page.getByLabel('Review name').fill('Full checkout')
  await page.getByLabel('Goal and audience').fill('Check monthly price visibility.')
  await page.getByLabel('Round budget').fill('1')
  await page.locator('input[type=file]').setInputFiles('client/assets/checkout-3.png')
  await click('Create review')
  async function reply(value) {
    await button('Get packet & reply').first().click()
    const response = page.waitForEvent('download')
    await click('Download private packet')
    const saved = await (await response).path()
    const { default: JSZip } = await import('jszip')
    const { readFile } = await import('node:fs/promises')
    const zip = await JSZip.loadAsync(await readFile(saved))
    assert.ok(zip.file('brief.txt'))
    assert.ok(zip.file(value.pick ? 'B-1.png' : 'screen-1.png'))
    await page.locator('dialog textarea').fill(JSON.stringify(value))
    await click('Save reply')
    await page.locator('dialog').waitFor({ state: 'hidden' })
  }
  const vote = (n) => ({
    scores: { Clarity: n, Hierarchy: n, Trust: n, Contrast: n, overall: n },
    verdict: 'Synthetic test verdict',
    findings: [],
  })
  await reply(vote(8))
  await reply(vote(8))
  await click('Add candidate')
  await page.locator('dialog textarea').fill('A smaller call to action')
  await page.locator('input[type=file]').setInputFiles('client/assets/checkout-1.png')
  await click('Start blind round')
  await reply(vote(5))
  await reply({ pick: 'A', verdict: 'Synthetic vote' })
  await page.getByText('reverted', { exact: true }).waitFor()
  await click('Run behavior checks')
  for (const form of await page.locator('.check').all()) {
    await form.locator('select').selectOption('pass')
    await form.locator('button').click()
    await page.getByText('Working…').waitFor({ state: 'hidden' })
  }
  await click('Complete review')
  await page.locator('.check button').first().waitFor({ state: 'detached' })
  await click('Delete review')
  await click('Delete permanently')
  await page.getByRole('heading', { name: 'Studio checkout' }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Browser checks passed:', pages ? 'Pages' : 'server')
} catch (e) {
  console.error((await page.locator('body').innerText()).slice(-800))
  await mkdir('.data', { recursive: true })
  await page.screenshot({ path: '.data/failure.png' })
  throw e
} finally {
  await browser.close()
  server.close()
  await db.close()
}
