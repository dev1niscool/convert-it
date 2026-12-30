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
    assert.match(await page.getAttribute('#files', 'accept'), /image\/heic/)
    await page.click('[data-dialog=formats]')
    const dialog = page.locator('dialog[open]')
    assert.ok(await dialog.evaluate((node) => node.scrollHeight === node.clientHeight))
    assert.ok(
      await page
        .locator('#formatResults')
        .evaluate((node) => node.scrollHeight > node.clientHeight),
    )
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
    // An odd-width image crosses a HEIC grid boundary. Check orientation,
    // the right-hand tile, the white alpha matte and exact dimensions.
    await page.click('[data-action=clear]')
    const original = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 1291
      canvas.height = 779
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#115dce'
      ctx.fillRect(0, 0, 645, 740)
      ctx.fillStyle = '#f05218'
      ctx.fillRect(645, 0, 646, 740)
      return canvas.toDataURL().split(',')[1]
    })
    await page.setInputFiles('#files', {
      name: 'tile.png',
      mimeType: 'image/png',
      buffer: Buffer.from(original, 'base64'),
    })
    await page.click('.row .format-button')
    await page.fill('#content input', 'heic')
    await page.click('[data-format=heic]')
    const encoded = await output('.download')
    assert.equal(encoded.toString('ascii', 4, 8), 'ftyp')
    assert.match(encoded.toString('ascii', 8, 45), /heic/)
    await page.click('[data-action=clear]')
    await page.setInputFiles('#files', {
      name: 'tile.heic',
      mimeType: 'image/heic',
      buffer: encoded,
    })
    await page.click('.row .format-button')
    await page.fill('#content input', 'png')
    await page.click('[data-format=png]')
    const decoded = await output('.download')
    const check = await page.evaluate(async (base64) => {
      const image = await createImageBitmap(new Blob([Uint8Array.fromBase64(base64)]))
      const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')
      ctx.drawImage(image, 0, 0)
      const at = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data)
      return [image.width, image.height, at(100, 100), at(1250, 500), at(400, 765)]
    }, decoded.toString('base64'))
    assert.deepEqual(check.slice(0, 2), [1291, 779])
    assert.ok(check[2][2] > check[2][0] + 100 && check[3][0] > check[3][2] + 100)
    assert.ok(check[4].slice(0, 3).every((v) => v > 240))
    // macOS icons have multiple size entries. The importer should select
    // the largest supported frame, including its transparent padding.
    await page.click('.row .format-button')
    await page.fill('#content input', 'macOS')
    await page.click('[data-format=icns]')
    const icon = await output('.download')
    assert.equal(icon.toString('ascii', 0, 4), 'icns')
    assert.equal(icon.readUInt32BE(4), icon.length)
    await page.click('[data-action=clear]')
    await page.setInputFiles('#files', {
      name: 'sample.icns',
      mimeType: 'image/icns',
      buffer: icon,
    })
    await page.click('.row .format-button')
    await page.click('[data-format=png]')
    const full = await output('.download')
    assert.equal(full.readUInt32BE(16), 1024)
    assert.equal(full.readUInt32BE(20), 1024)
    await page.click('[data-action=clear]')
    const pages = await PDFDocument.create()
    pages.addPage([200, 100])
    pages.addPage([100, 200])
    await page.setInputFiles('#files', {
      name: 'pages.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(await pages.save()),
    })
    await page.click('.row .format-button')
    await page.fill('#content input', 'heif')
    await page.click('[data-format=heif]')
    const images = unzipSync(await output('.download'))
    assert.deepEqual(Object.keys(images), ['pages-1.heif', 'pages-2.heif'])
    for (const image of Object.values(images))
      assert.match(Buffer.from(image).toString('ascii', 8, 45), /heic/)
    await page.click('[data-action=clear]')
    await page.setInputFiles('#files', {
      name: 'broken.heic',
      mimeType: 'image/heic',
      buffer: Buffer.from('INVALID'),
    })
    await page.click('[data-action=run]')
    await page.waitForSelector('#workspace .error')
    assert.equal(await page.locator('.download').count(), 0)
    assert.deepEqual(unexpected, [])
  },
)
