import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { PDFDocument } from 'pdf-lib'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'

const site = process.env.SITE_URL
test(
  'HEIC and HEIF work locally with individual and batch format search',
  { skip: !site, timeout: 120000 },
  async (t) => {
    const browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || 'google-chrome',
    })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } })
    const unexpected = [],
      requests = []
    page.on('request', (req) => {
      if (req.url().startsWith('blob:') || req.url().startsWith('data:')) return
      requests.push(req.url())
      if (!req.url().startsWith(site) || req.method() !== 'GET') unexpected.push(req.url())
    })
    page.on('pageerror', (error) => unexpected.push(error.message))
    await page.goto(site)
    await page.click('[data-dialog=formats]')
    await page.fill('#content input', '.HEIC')
    assert.match(await page.innerText('#formatResults'), /From HEIC[\s\S]*JPG, PNG/)
    await page.click('#close')
    // Original, synthetic image with a blue left half and an orange right half.
    const buffer = await readFile(new URL('fixtures/phone.heic', import.meta.url))
    const photo = { name: 'photo.HEIC', mimeType: 'image/heic', buffer }
    await page.setInputFiles('#files', photo)
    assert.equal(await page.innerText('.row .format-button'), 'JPG')
    assert.ok(!requests.some((url) => url.endsWith('magick.wasm')))
    const output = async (selector) => {
      await page.click('[data-action=run]')
      await page
        .locator(selector + ',#workspace .error')
        .first()
        .waitFor()
      assert.equal(await page.locator('#workspace .error').count(), 0)
      const [download] = await Promise.all([page.waitForEvent('download'), page.click(selector)])
      return readFile(await download.path())
    }
    const jpg = await output('.download')
    assert.equal(jpg.readUInt16BE(), 0xffd8)
    const pixels = await page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.fromBase64(data)]))
      const surface = new OffscreenCanvas(bitmap.width, bitmap.height)
      const ctx = surface.getContext('2d')
      ctx.drawImage(bitmap, 0, 0)
      const sample = (x) => Array.from(ctx.getImageData(x, 80, 1, 1).data)
      return [bitmap.width, bitmap.height, sample(60), sample(540)]
    }, jpg.toString('base64'))
    const [width, height, left, right] = pixels
    assert.deepEqual([width, height], [640, 420])
    assert.ok(left[2] - left[0] > 100 && right[0] - right[2] > 100)
    await page.click('.row .format-button')
    await page.fill('#content input', 'pdf')
    await page.click('[data-format=pdf]')
    const documentPdf = await PDFDocument.load(await output('.download'))
    assert.deepEqual(documentPdf.getPage(0).getSize(), { width: 480, height: 315 })
    await page.setInputFiles('#files', { ...photo, name: 'photo.heif', mimeType: 'image/heif' })
    await page.click('.all .format-button')
    await page.fill('#content input', 'png')
    await page.press('#content input', 'Enter')
    assert.equal(await page.locator('dialog[open]').count(), 0)
    assert.deepEqual(await page.locator('.row .format-button').allTextContents(), ['PNG', 'PNG'])
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const entries = unzipSync(await output('[data-action=zip]'))
    assert.deepEqual(Object.keys(entries), ['photo.png', 'photo (2).png'])
    for (const png of Object.values(entries))
      assert.equal(Buffer.from(png).toString('ascii', 1, 4), 'PNG')
    assert.deepEqual(unexpected, [])
  },
)
