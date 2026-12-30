import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { zipSync, unzipSync, strToU8 } from 'fflate'
import { chromium } from 'playwright-core'
import { groups, formats, uniqueName } from '../src/formats.js'

test('all listed routes have unambiguous, unique extension names', () => {
  const inputs = groups.flatMap((g) => g.inputs)
  assert.equal(new Set(inputs).size, inputs.length)
  for (const input of inputs) {
    const { outputs } = formats('FILE.' + input.toUpperCase())
    assert.equal(new Set(outputs).size, outputs.length)
    for (const ext of [input, ...outputs]) assert.match(ext, /^[a-z0-9_][a-z0-9._-]*$/)
  }
  assert.equal(formats('archive.TAR.GZ').ext, 'tar.gz')
  assert.equal(uniqueName('a.tar.gz', new Set(['a.tar.gz'])), 'a (2).tar.gz')
  assert.equal(uniqueName('name', new Set(['name'])), 'name (2)')
  assert.ok(formats('photo.HEIC').outputs.includes('jpg'))
  assert.ok(formats('audio.flac').outputs.includes('opus'))
  assert.ok(formats('video.avi').outputs.includes('mp4'))
  assert.ok(formats('captions.srt').outputs.includes('vtt'))
})

const site = process.env.SITE_URL
test(
  'local document, spreadsheet, data, archive, font and 3D model round trips',
  { skip: !site, timeout: 180000 },
  async (t) => {
    const browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || 'google-chrome',
    })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    const issues = []
    page.on('pageerror', (error) => issues.push(error.message))
    page.on('request', (request) => {
      if (request.url().startsWith('blob:')) return
      if (!request.url().startsWith(site) || request.method() !== 'GET') issues.push(request.url())
    })
    page.on('response', (r) => {
      if (!r.ok() && r.status() !== 304) issues.push(r.status() + ' ' + r.url())
    })
    await page.goto(site)
    async function convert(name, data, to, failure) {
      await page.setInputFiles('#files', {
        name,
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(data),
      })
      if (await page.locator('.row .format-button').count()) {
        await page.click('.row .format-button')
        await page.fill('#content input', to)
        await page.click('[data-format="' + to + '"]')
      } else await page.selectOption('.row select', to)
      await page.click('[data-action=run]')
      const result = page.locator('#workspace .error, #workspace .download').first()
      await result.waitFor({ timeout: 60000 })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      let bytes
      if (failure) assert.match(await result.innerText(), failure)
      else {
        assert.match(await result.innerText(), /Download/)
        const [d] = await Promise.all([page.waitForEvent('download'), result.click()])
        assert.ok(d.suggestedFilename().endsWith('.' + to))
        bytes = await readFile(await d.path())
        assert.ok(bytes.length > 0)
      }
      await page.click('[data-action=clear]')
      return bytes
    }
    const doc = await convert(
      'sample.md',
      '# Title\n\n**Important** text.\n\n<script>alert(1)</script>\n\n![image](https://example.invalid/img.png)',
      'docx',
    )
    const parts = unzipSync(doc)
    assert.match(Buffer.from(parts['word/document.xml']).toString(), /Important/)
    assert.doesNotMatch(
      Buffer.from(parts['word/_rels/document.xml.rels']).toString(),
      /example.invalid/,
    )
    const html = (await convert('sample.docx', doc, 'html')).toString()
    assert.match(html, /Content-Security-Policy/)
    assert.match(html, /<strong>Important<\/strong>/)
    assert.doesNotMatch(html, /<script|example\.invalid/)
    const code = (await convert('example.py', 'print("<script>")', 'html')).toString()
    assert.match(code, /sourceCode/)
    assert.doesNotMatch(code, /<script>/)
    const rows = 'Name,Value\nAlice,"=1+1"\nBob,39'
    const workbook = await convert('sheet.csv', rows, 'xlsx')
    const sheet = Buffer.from(unzipSync(workbook)['xl/worksheets/sheet1.xml']).toString()
    assert.doesNotMatch(sheet, /<f[ >]/)
    const table = (
      await convert('table.csv', 'Note,Value\nText,<script>alert(1)</script>', 'html')
    ).toString()
    assert.match(table, /Content-Security-Policy/)
    assert.match(table, /&lt;script&gt;/)
    assert.doesNotMatch(table, /<script>/)
    const ods = await convert('sheet.xlsx', workbook, 'ods')
    assert.equal(
      (await convert('sheet.ods', ods, 'csv')).toString(),
      "Name,Value\r\nAlice,'=1+1\r\nBob,39",
    )
    const toml = await convert('config.yaml', 'title: Project\ncount: 42', 'toml')
    assert.deepEqual(JSON.parse(await convert('config.toml', toml, 'json')), {
      title: 'Project',
      count: 42,
    })
    const files = {
      'résumé.txt': strToU8('a little text'),
      'folder/hello.bin': Uint8Array.from([0, 255, 42]),
    }
    const seven = await convert('files.zip', zipSync(files), '7z')
    const tgz = await convert('files.7z', seven, 'tar.gz')
    const zip = await convert('files.tar.gz', tgz, 'zip')
    assert.deepEqual({ ...unzipSync(zip) }, files)
    await convert(
      'paths.zip',
      zipSync({ '../unsafe.txt': strToU8('test') }),
      'tar',
      /unsafe|unsupported/i,
    )
    const compressed = await convert('table.csv', rows, 'zst')
    assert.equal((await convert('table.csv.zst', compressed, 'csv')).toString(), rows)
    const b64 = await convert('data.bin', Buffer.from([0, 1, 42, 255]), 'b64')
    assert.equal((await convert('data.b64', b64, 'hex')).toString(), '00012aff')
    assert.deepEqual(await convert('data.bin.b64', b64, 'bin'), Buffer.from([0, 1, 42, 255]))
    const font = await readFile(
      new URL(
        '../node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2',
        import.meta.url,
      ),
    )
    const packed = await convert('font.woff2', font, 'woff')
    assert.equal(packed.toString('ascii', 0, 4), 'wOFF')
    const ttf = await convert('font.woff', packed, 'ttf')
    assert.equal(ttf.readUInt32BE(), 0x10000)
    const tetra = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nf 1 3 2\nf 1 2 4\nf 2 3 4\nf 3 1 4\n'
    const glb = await convert('shape.obj', tetra, 'glb')
    assert.equal(glb.toString('ascii', 0, 4), 'glTF')
    const stl = await convert('shape.glb', glb, 'stl')
    assert.equal(stl.readUInt32LE(80), 4)
    const mesh = (await convert('shape.stl', stl, 'obj')).toString()
    assert.equal(mesh.match(/^f /gm).length, 4)
    const external = {
      asset: { version: '2.0' },
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [
        {
          bufferView: 0,
          componentType: 5126,
          count: 3,
          type: 'VEC3',
          min: [0, 0, 0],
          max: [1, 1, 1],
        },
      ],
      bufferViews: [{ buffer: 0, byteLength: 36 }],
      buffers: [{ uri: 'https://example.invalid/vertices.bin', byteLength: 36 }],
    }
    await convert('model.gltf', JSON.stringify(external), 'stl', /self-contained/)
    assert.deepEqual(issues, [])
  },
)
