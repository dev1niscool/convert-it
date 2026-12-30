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
    const choose = async (type) => {
      if (await page.locator('.row .format-button').count()) {
        await click('.row .format-button')
        await page.fill('#content input', type)
        await click('[data-format="' + type + '"]')
      } else await page.locator('.row select').selectOption(type)
    }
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
    await click('[data-action=clear]')
    // A short silent PCM clip exercises FFmpeg without loading any outside media.
    const wav = Buffer.alloc(8044)
    wav.write('RIFF')
    wav.writeUInt32LE(wav.length - 8, 4)
    wav.write('WAVEfmt ', 8)
    wav.writeUInt32LE(16, 16)
    wav.writeUInt16LE(1, 20)
    wav.writeUInt16LE(1, 22)
    wav.writeUInt32LE(8000, 24)
    wav.writeUInt32LE(16000, 28)
    wav.writeUInt16LE(2, 32)
    wav.writeUInt16LE(16, 34)
    wav.write('data', 36)
    wav.writeUInt32LE(wav.length - 44, 40)
    await attach([{ name: 'silence.wav', mimeType: 'audio/wav', buffer: wav }])
    await choose('flac')
    await click('[data-action=run]')
    const flac = await save('.download')
    assert.equal(flac.toString('ascii', 0, 4), 'fLaC')
    await choose('aiff')
    await click('[data-action=run]')
    const aiff = await save('.download')
    assert.equal(aiff.toString('ascii', 8, 12), 'AIFF')
    await click('[data-action=clear]')
    await attach([
      {
        name: 'captions.srt',
        mimeType: 'text/plain',
        buffer: Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nLocal captions\n'),
      },
    ])
    await choose('vtt')
    await click('[data-action=run]')
    const captions = (await save('.download')).toString()
    assert.match(captions, /^WEBVTT/)
    assert.match(captions, /Local captions/)
    await click('[data-action=clear]')
    // A ProTracker file containing a single empty pattern, no samples.
    const silent = Buffer.alloc(2108)
    silent[950] = 1
    silent.write('M.K.', 1080)
    await attach([{ name: 'empty.mod', mimeType: 'application/octet-stream', buffer: silent }])
    await choose('wav')
    await click('[data-action=run]')
    const audio = await save('.download')
    assert.equal(audio.toString('ascii', 8, 12), 'WAVE')
    assert.equal(audio.readUInt32LE(40), audio.length - 44)
    assert.equal(audio.readUInt32LE(24), 44100)
    await click('[data-action=clear]')
    await attach([
      { name: 'message.txt', mimeType: 'text/plain', buffer: Buffer.from('Sample text') },
    ])
    await choose('docx')
    await click('[data-action=run]')
    const docx = await save('.download')
    await click('[data-action=clear]')
    await attach([
      {
        name: 'roundtrip.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: docx,
      },
    ])
    await choose('txt')
    await click('[data-action=run]')
    assert.equal((await save('.download')).toString(), 'Sample text')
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
    // Make a protected fixture in memory and pass it through the public UI.
    const encrypted = await page.evaluate(async (base64) => {
      const w = new Worker('./qpdf-worker.js')
      const file = new Blob([Uint8Array.fromBase64(base64)])
      const result = await new Promise((resolve, reject) => {
        w.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data.result))
        w.onerror = reject
        w.postMessage({ task: 'protect', file, password: 'test PDF 🍊' })
      })
      w.terminate()
      return result.toBase64()
    }, big.buffer.toString('base64'))
    const locked = { ...big, name: 'protected.pdf', buffer: Buffer.from(encrypted, 'base64') }
    const enter = async (value) => {
      await page.fill('#pdfPassword', value)
      await click('#submitPassword')
    }
    await click('[data-tool=compress]')
    await click('[data-action=clear]')
    await attach([locked])
    await page.check('input[value=extreme]')
    assert.equal(await page.locator('#workspace input[type=checkbox]').count(), 0)
    assert.doesNotMatch(
      await page.innerText('#workspace'),
      /Keep text selectable|Pages may become images/i,
    )
    await click('[data-action=run]')
    await enter('incorrect')
    await page.waitForSelector('#passwordError:not(:empty)')
    assert.equal(await page.inputValue('#pdfPassword'), '')
    await enter('test PDF 🍊')
    const compressed = await save('a.download')
    assert.ok(compressed.length < locked.buffer.length)
    const flattened = (await page.innerText('.success')).includes('Flattened')
    await page.check('input[value=standard]')
    assert.equal(await page.locator('.download').count(), 0)
    await click('[data-action=run]')
    await click('#cancelPassword')
    await page.waitForSelector('.error')
    assert.equal(await page.locator('.download').count(), 0)
    await click('[data-tool=merge]')
    await attach([locked, small])
    await click('[data-action=run]')
    await enter('test PDF 🍊')
    await page.fill('#confirmPassword', 'different password')
    await enter('merged password')
    assert.match(await page.innerText('#passwordError'), /match/)
    await page.fill('#confirmPassword', 'merged password')
    await click('#submitPassword')
    const protectedMerge = await save('.controls a')
    // Reopen both results through the independent PDF.js reader.
    await click('[data-tool=convert]')
    await click('[data-action=clear]')
    for (const [buffer, password, pages, asImage] of [
      [compressed, 'test PDF 🍊', 1, flattened],
      [protectedMerge, 'merged password', 2],
    ]) {
      await attach([{ ...locked, buffer }])
      await choose(asImage ? 'png' : 'txt')
      await click('[data-action=run]')
      // Requiring the prompt, rejecting an incorrect password, and successfully
      // opening with the expected one verifies protection independently of qpdf.
      await enter('wrong password')
      await page.waitForSelector('#passwordError:not(:empty)')
      assert.equal(await page.locator('.download').count(), 0)
      await enter(password)
      const extracted = await save('.download')
      if (asImage) assert.equal(extracted.toString('ascii', 1, 4), 'PNG')
      else
        assert.equal(extracted.toString().trim(), Array(pages).fill('Selectable text').join('\n\n'))
      assert.equal(await page.inputValue('#pdfPassword'), '')
      await click('[data-action=clear]')
    }
    assert.deepEqual(errors, [])
  },
)
