import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { PDFDocument } from 'pdf-lib'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'

const base = process.env.SITE_URL
test(
  'browser conversion, compression, reorder and privacy',
  { skip: !base, timeout: 150000 },
  async (t) => {
    const browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || 'google-chrome',
    })
    t.after(() => browser.close())
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('request', (req) => {
      const url = req.url()
      if (url.startsWith('blob:' + new URL(base).origin + '/')) return
      if (req.method() !== 'GET' || !url.startsWith(base)) errors.push(req.method() + ' ' + url)
    })
    page.on('response', (r) => {
      if (!r.ok() && r.status() !== 304) errors.push(r.status() + ' ' + r.url())
    })
    const click = (s) => page.locator(s).first().click()
    const attach = (items) => page.locator('#files').setInputFiles(items)
    const save = async (selector) => {
      const [download] = await Promise.all([page.waitForEvent('download'), click(selector)])
      return readFile(await download.path())
    }
    await page.goto(base)
    const image = await page.evaluate(() => {
      const c = document.createElement('canvas')
      c.width = 900
      c.height = 1200
      const ctx = c.getContext('2d'),
        im = ctx.createImageData(900, 1200)
      for (let i = 0; i < im.data.length; i += 4) {
        im.data[i] = i % 256
        im.data[i + 1] = (i / 3600) % 256
        im.data[i + 2] = (i / 12) % 256
        im.data[i + 3] = 255
      }
      ctx.putImageData(im, 0, 0)
      return c.toDataURL('image/jpeg', 1).split(',')[1]
    })
    const photo = {
      name: 'photo.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from(image, 'base64'),
    }
    await attach([photo, photo])
    await click('[data-action=run]')
    const zip = unzipSync(await save('[data-action=zip]'))
    assert.deepEqual(Object.keys(zip), ['photo.png', 'photo (2).png'])
    assert.equal(zip['photo.png'][0], 137)
    const pdf = async (width, picture) => {
      const doc = await PDFDocument.create()
      const sheet = doc.addPage([width, 800])
      if (picture)
        sheet.drawImage(await doc.embedJpg(photo.buffer), { x: 0, y: 0, width: width, height: 780 })
      sheet.drawText('Selectable text', { x: 30, y: 740 })
      return {
        name: 'test' + width + '.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from(await doc.save()),
      }
    }
    const big = await pdf(600, true),
      small = await pdf(400, false)
    await click('[data-tool=compress]')
    await attach([big])
    let size = big.buffer.length
    for (const level of ['minimal', 'standard', 'extreme']) {
      await page.check('input[value=' + level + ']')
      await click('[data-action=run]')
      const result = await save('.download')
      assert.ok(result.length < size)
      assert.equal((await PDFDocument.load(result)).getPageCount(), 1)
      size = result.length
    }
    await click('[data-tool=merge]')
    await attach([big, small])
    await page.locator('.file-icon img').nth(1).waitFor()
    await page.locator('.row').first().dragTo(page.locator('.row').last())
    await page.setViewportSize({ width: 360, height: 760 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await click('[data-action=run]')
    const merged = await PDFDocument.load(await save('.controls a'))
    assert.deepEqual(
      merged.getPages().map((p) => p.getWidth()),
      [400, 600],
    )
    await click('[data-action=clear]')
    await attach([photo])
    assert.match(await page.innerText('#notice'), /PDFs only/)
    assert.deepEqual(errors, [])
  },
)
