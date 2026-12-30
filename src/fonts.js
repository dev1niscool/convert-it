import { zlibSync, unzlibSync } from './vendor/fflate.js'

const maxSize = 32 * 1024 ** 2
const align = (n) => (n + 3) & ~3
const read = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
const otto = 0x4f54544f,
  ttf = 0x10000,
  woff = 0x774f4646,
  woff2 = 0x774f4632,
  collection = 0x74746366
const assert = (ok) => {
  if (!ok) throw Error('Invalid, unsupported or oversized font.')
}

// A WOFF1 file stores the same OpenType tables with separate zlib streams.
// This keeps glyph outlines, shaping tables and variation axes intact.
function tables(bytes) {
  const header = read(bytes)
  const signature = header.getUint32(0)
  const packed = signature === woff
  const start = signature === collection ? header.getUint32(12) : 0
  const type = header.getUint32(packed ? 4 : start)
  assert(type === ttf || type === otto || type === 0x74727565)
  const count = header.getUint16(packed ? 12 : start + 4)
  assert(count > 0 && count <= 256)
  let size = 0
  const chunks = []
  for (let i = 0; i < count; ++i) {
    const entry = packed ? 44 + i * 20 : start + 12 + i * 16
    const get = (n) => header.getUint32(entry + n)
    const tag = get(0),
      checksum = get(packed ? 16 : 4),
      offset = get(packed ? 4 : 8)
    const length = get(12),
      compressed = packed ? get(8) : length
    size += length
    assert(size <= maxSize && compressed <= length && offset + compressed <= bytes.length)
    const source = bytes.subarray(offset, offset + compressed)
    const data = compressed < length ? unzlibSync(source, { out: new Uint8Array(length) }) : source
    assert(data.length === length)
    chunks.push({ tag, checksum, data })
  }
  return { type, chunks }
}

function assemble({ type, chunks }, packed) {
  const count = chunks.length
  const fullSize = 12 + count * 16 + chunks.reduce((n, c) => n + align(c.data.length), 0)
  let length = packed ? 44 + 20 * count : 12 + 16 * count
  const entries = chunks.map((item) => {
    const zipped = packed ? zlibSync(item.data) : item.data
    const data = zipped.length < item.data.length ? zipped : item.data
    const offset = length
    length += align(data.length)
    return { data, offset, item }
  })
  const bytes = new Uint8Array(length)
  const header = read(bytes)
  const u16 = (offset, value) => header.setUint16(offset, value)
  const u32 = (offset, value) => header.setUint32(offset, value)
  if (packed) {
    u32(0, woff)
    u32(4, type)
    u32(8, length)
    u16(12, count)
    u32(16, fullSize)
    u16(20, 1)
  } else {
    const selector = Math.floor(Math.log2(count)),
      search = 16 * 2 ** selector
    u32(0, type)
    u16(4, count)
    u16(6, search)
    u16(8, selector)
    u16(10, count * 16 - search)
  }
  let head
  entries.forEach(({ data, offset, item }, i) => {
    const entry = packed ? 44 + 20 * i : 12 + 16 * i
    u32(entry, item.tag)
    u32(entry + 4, packed ? offset : item.checksum)
    u32(entry + 8, packed ? data.length : offset)
    u32(entry + 12, item.data.length)
    if (packed) u32(entry + 16, item.checksum)
    bytes.set(data, offset)
    if (item.tag === 0x68656164 && item.data.length >= 12) head = offset
  })
  assert(head)
  if (!packed) {
    u32(head + 8, 0)
    let sum = 0
    for (let i = 0; i < length; i += 4) sum = (sum + header.getUint32(i)) >>> 0
    u32(head + 8, 0xb1b0afba - sum)
  }
  return bytes
}

async function sfnt(file) {
  const data = new Uint8Array(await file.arrayBuffer())
  const signature = read(data).getUint32(0)
  if (signature === woff2) {
    assert(read(data).getUint32(16) <= maxSize)
    const { decompress } = await import('./vendor/font/woff2.js')
    const decoded = await decompress(data)
    assert(decoded.length <= maxSize)
    return decoded
  }
  if (signature === woff || signature === collection) return assemble(tables(data), false)
  tables(data)
  return data
}

export async function convertFont({ file, to }) {
  const bytes = await sfnt(file)
  const type = read(bytes).getUint32(0)
  let result
  if (to === 'woff') result = assemble(tables(bytes), true)
  else if (to === 'woff2') {
    const { compress } = await import('./vendor/font/woff2.js')
    result = await compress(bytes)
  } else if (to === 'ttf') {
    if (type === otto) throw Error('This font uses CFF outlines. Choose OTF to keep them.')
    result = bytes
  } else if (to === 'otf' && type === otto) result = bytes
  else {
    const { parse } = await import('./vendor/font/opentype.mjs')
    const font = parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length))
    if (to === 'otf') {
      try {
        result = font.toArrayBuffer()
      } catch (error) {
        // The writer cannot serialize all complex-script substitution rules.
        if (!/lookup type|not yet supported/i.test(error.message)) throw error
        delete font.tables.gsub
        result = font.toArrayBuffer()
      }
      assert(new DataView(result).getUint32(0) === otto)
    } else if (to === 'svg') {
      const lines = [
        'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
        'abcdefghijklmnopqrstuvwxyz',
        '0123456789 !? @#%+&',
      ]
      const size = Math.min(56, ...lines.map((text) => 1120 / font.getAdvanceWidth(text, 1)))
      const paths = lines
        .map((text, i) => font.getPath(text, 40, 88 + i * 92, size).toSVG(2))
        .join('')
      result =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 330" width="1200" height="330">' +
        paths +
        '</svg>'
    }
  }
  if (!result) throw Error('Unsupported font conversion.')
  return new Blob([result], { type: 'application/octet-stream' })
}
