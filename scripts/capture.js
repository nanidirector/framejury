import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'

export async function capture(url, folder, sizes = ['1280x800', '390x844']) {
  const target = new URL(url)
  if (!['http:', 'https:', 'file:'].includes(target.protocol))
    throw Error('Supply your local preview or a site you own.')
  await mkdir(folder, { recursive: true })
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
  const files = []
  try {
    for (const size of sizes) {
      if (!/^\d{2,4}x\d{2,4}$/.test(size)) throw Error('Use WIDTHxHEIGHT, e.g. 1280x800')
      const [width, height] = size.split('x').map(Number)
      const page = await browser.newPage({
        viewport: { width, height },
        reducedMotion: 'reduce',
        colorScheme: 'light',
        locale: 'en-US',
        timezoneId: 'UTC',
      })
      await page.goto(url, { waitUntil: 'load' })
      if (process.env.READY_SELECTOR) await page.waitForSelector(process.env.READY_SELECTOR)
      await page.evaluate(() => document.fonts.ready)
      const name = size + '.png'
      const bytes = await page.screenshot({ path: resolve(folder, name), animations: 'disabled' })
      files.push({ name, width, height, sha256: createHash('sha256').update(bytes).digest('hex') })
      await page.close()
    }
    await writeFile(resolve(folder, 'manifest.json'), JSON.stringify(files, null, 2))
    return files
  } finally {
    await browser.close()
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [url, folder, ...sizes] = process.argv.slice(2)
  if (!url || !folder) throw Error('npm run capture -- URL DIRECTORY [1280x800 390x844]')
  console.table(await capture(url, folder, sizes.length ? sizes : undefined))
}
