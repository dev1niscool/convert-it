import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { PDFDocument, PDFName } from 'pdf-lib'
import { readFile } from 'node:fs/promises'

const site = process.env.SITE_URL

// Use a real image large enough to exercise phone photos, without committing
// a giant fixture. The blue and orange areas let us detect empty output.
async function photoScan(page) {
  const base64 = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 6400
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#153991'
    ctx.fillRect(0, 0, 3200, 6400)
    ctx.fillStyle = '#f66314'
    ctx.fillRect(3200, 0, 3200, 6400)
    const data = c.toDataURL('image/jpeg', 0.95).split(',')[1]
    c.width = c.height = 0
    return data
  })
  const doc = await PDFDocument.create()
  const photo = await doc.embedJpg(Buffer.from(base64, 'base64'))
  await photo.embed()
  const dict = doc.context.lookup(photo.ref).dict
  dict.set(PDFName.of('Decode'), doc.context.obj([0, 1, 0, 1, 0, 1]))
  dict.set(PDFName.of('DecodeParms'), doc.context.obj({ ColorTransform: 1 }))
  dict.set(PDFName.of('ImageMask'), doc.context.obj(false))
  const sheet = doc.addPage([600, 600])
  sheet.drawImage(photo, { width: 600, height: 600 })
  sheet.drawText('Selectable label', { x: 35, y: 540 })
  return Buffer.from(await doc.save())
}

// An inverted sample mapping needs the PDF image renderer. Alternates
// prevent replacing the image in place and force full-page compression.
async function layeredScan(inverted = false) {
  const doc = await PDFDocument.create()
  const { context } = doc
  const data = new Uint8Array(1152 * 1152 * 3)
  let seed = 71
  for (let i = 0; i < data.length; i += 3) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const blue = (i / 3) % 1152 < 576
    data[i] = (blue ? 10 : 204) + (seed & 31)
    data[i + 1] = 60 + ((seed >> 10) & 31)
    data[i + 2] = (blue ? 182 : 4) + ((seed >> 22) & 31)
  }
  if (inverted) for (let i = 0; i < data.length; i++) data[i] = 255 - data[i]
  const image = context.flateStream(data, {
    Type: 'XObject',
    Subtype: 'Image',
    Width: 1152,
    Height: 1152,
    ColorSpace: 'DeviceRGB',
    BitsPerComponent: 8,
    ...(inverted ? { Decode: [1, 0, 1, 0, 1, 0] } : { Alternates: [] }),
  })
  const ref = context.register(image)
  // Reuse the same inverted image often enough that the optimized
  // document is smaller than a separate rendered copy of every page.
  for (let i = 0; i < (inverted ? 6 : 2); i++) {
    const page = doc.addPage([600, 600])
    page.node.setXObject(PDFName.of('Scan'), ref)
    page.node.addContentStream(
      context.register(context.flateStream('q 600 0 0 600 0 0 cm /Scan Do Q')),
    )
    page.drawText('Page ' + (i + 1), { x: 35, y: 540 })
  }
  return Buffer.from(await doc.save())
}

async function inspect(page, count, bytes) {
  const results = await page.evaluate(async (bytes) => {
    const pdf = await import('./vendor/build/pdf.min.mjs')
    pdf.GlobalWorkerOptions.workerSrc = new URL(
      './vendor/build/pdf.worker.min.mjs',
      location.href,
    ).href
    const data = Uint8Array.fromBase64(bytes)
    const job = pdf.getDocument({ data, isEvalSupported: false })
    try {
      const doc = await job.promise
      const result = []
      for (let i = 1; i <= doc.numPages; i++) {
        const p = await doc.getPage(i)
        const viewport = p.getViewport({ scale: 0.25 })
        const c = document.createElement('canvas')
        c.width = viewport.width
        c.height = viewport.height
        const ctx = c.getContext('2d')
        await p.render({ canvas: c, canvasContext: ctx, viewport }).promise
        const pixel = (x) => Array.from(ctx.getImageData(x, 75, 1, 1).data)
        result.push({
          text: (await p.getTextContent()).items.map((item) => item.str).join(''),
          left: pixel(35),
          right: pixel(115),
        })
      }
      return result
    } finally {
      await job.destroy()
    }
  }, bytes.toString('base64'))
  assert.equal(results.length, count)
  for (const { left, right } of results) {
    assert.ok(left[2] > left[0] + 70, 'Missing blue area')
    assert.ok(right[0] > right[2] + 70, 'Missing orange area')
  }
  return results
}

test(
  'Extreme handles large photos, limited browsers and failed page rendering',
  { skip: !site, timeout: 120000 },
  async (t) => {
    const browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || 'google-chrome',
    })
    t.after(() => browser.close())
    const page = await browser.newPage()
    await page.addInitScript(() => {
      window.OffscreenCanvas = undefined
      Promise.try = undefined
      Uint8Array.fromHex = undefined
    })
    const run = async (buffer, level = 'extreme') => {
      await page.goto(site)
      await page.click('[data-tool=compress]')
      await page.setInputFiles('#files', { name: 'scan.pdf', mimeType: 'application/pdf', buffer })
      await page.check('input[value=' + level + ']')
      assert.equal(await page.locator('#workspace input[type=checkbox]').count(), 0)
      await page.click('[data-action=run]')
      await page.locator('.download,.error').first().waitFor()
    }
    const checkSize = async (original) => {
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('.download')])
      const bytes = await readFile(await download.path())
      assert.ok(
        bytes.length < original.length * 0.1,
        'Expected a substantial saving on a large scan',
      )
      return bytes
    }
    await page.goto(site)
    const large = await photoScan(page)
    await run(large, 'standard')
    assert.equal((await inspect(page, 1, await checkSize(large)))[0].text, 'Selectable label')

    const inverted = await layeredScan(true)
    await run(inverted)
    const originalText = await inspect(page, 6, await checkSize(inverted))
    assert.deepEqual(
      originalText.map((p) => p.text),
      ['Page 1', 'Page 2', 'Page 3', 'Page 4', 'Page 5', 'Page 6'],
    )

    // Fail on the second page once. A successful retry must start from
    // page one, so the complete output contains two pages, not one or three.
    await page.addInitScript(() => {
      const toBlob = HTMLCanvasElement.prototype.toBlob
      window.encodes = 0
      HTMLCanvasElement.prototype.toBlob = function (done, ...args) {
        if (++window.encodes === 2) return done(null)
        return toBlob.call(this, done, ...args)
      }
    })
    const layered = await layeredScan()
    await run(layered)
    const result = await checkSize(layered)
    assert.match(await page.innerText('.success'), /Flattened/)
    const images = await inspect(page, 2, result)
    assert.deepEqual(
      images.map((p) => p.text),
      ['', ''],
    )
    assert.equal(await page.evaluate(() => window.encodes), 4)

    // Simulate the rendering module being unavailable and ensure a metadata
    // rewrite cannot conceal the failure as successful compression.
    await page.route('**/pdf.min.mjs', (route) => route.abort())
    await run(layered)
    assert.match(await page.innerText('.error'), /Could not render/)
    assert.equal(await page.locator('.download').count(), 0)
    await run(layered, 'standard')
    assert.equal(await page.locator('.success').count(), 0)
    assert.match(await page.innerText('.details'), /Original kept/)
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('.download')])
    assert.equal(download.suggestedFilename(), 'scan.pdf')
    assert.deepEqual(await readFile(await download.path()), layered)
  },
)
