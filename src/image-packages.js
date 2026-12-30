// Modern macOS icon files contain several PNG or JPEG 2000 representations.
// Read the largest supported frame. Ignore resource names and old mask data.
const iconSizes = {
  icp4: 16,
  icp5: 32,
  icp6: 64,
  ic07: 128,
  ic08: 256,
  ic09: 512,
  ic10: 1024,
  ic11: 32,
  ic12: 64,
  ic13: 256,
  ic14: 512,
}
const pngMagic = [137, 80, 78, 71, 13, 10, 26, 10]
const jp2Magic = [0, 0, 0, 12, 106, 80, 32, 32, 13, 10, 135, 10]
const starts = (bytes, magic) => magic.every((b, i) => bytes[i] === b)

async function readIcon(file) {
  const data = new Uint8Array(await file.arrayBuffer())
  const view = new DataView(data.buffer)
  const tag = (i) => String.fromCharCode(...data.subarray(i, i + 4))
  const error = () => {
    throw Error('Use a macOS icon containing a PNG or JPEG 2000 image.')
  }
  if (data.length < 16 || tag(0) !== 'icns' || view.getUint32(4) !== data.length) error()
  let max = 0,
    result,
    count = 0
  for (let pos = 8; pos < data.length;) {
    if (pos + 8 > data.length || ++count > 1024) error()
    const size = iconSizes[tag(pos)]
    const length = view.getUint32(pos + 4)
    if (length < 8 || pos + length > data.length) error()
    if (size > max) {
      const bytes = data.subarray(pos + 8, pos + length)
      if (starts(bytes, pngMagic) || starts(bytes, jp2Magic)) {
        max = size
        result = new Blob([bytes], { type: starts(bytes, pngMagic) ? 'image/png' : 'image/jp2' })
      }
    }
    pos += length
  }
  if (!result) error()
  return result
}

export async function unpackImage({ file, ext }) {
  if (file.size > 96 * 1024 ** 2) throw Error('This image package exceeds 96 MiB.')
  if (ext === 'icns') return readIcon(file)
  if (!['kra', 'ora'].includes(ext)) throw Error('Unsupported image package.')
  // Read only the stored composite. Never interpret scripts, XML or layer files.
  const { unzipSync } = await import('./vendor/fflate.js')
  let count = 0,
    found = false
  const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(entry) {
      if (++count > 4000) throw Error('Too many layers or parts in this image.')
      if (entry.name !== 'mergedimage.png') return false
      if (found || entry.originalSize > 64 * 1024 ** 2)
        throw Error('Invalid or oversized composite image.')
      found = true
      return true
    },
  })
  const merged = parts['mergedimage.png']
  if (!merged || !starts(merged, pngMagic))
    throw Error('This project needs a merged image. Save with a composite in your drawing app.')
  return new Blob([merged], { type: 'image/png' })
}

function header(type, length) {
  const bytes = new Uint8Array(8)
  bytes.set(new TextEncoder().encode(type))
  new DataView(bytes.buffer).setUint32(4, length)
  return bytes
}

export async function createIcon(file) {
  const bitmap = await createImageBitmap(file)
  const surface = new OffscreenCanvas(1, 1)
  const sizes = new Map()
  const blocks = []
  let total = 8
  try {
    for (const [type, size] of Object.entries(iconSizes)) {
      if (!sizes.has(size)) {
        surface.width = surface.height = size
        const ctx = surface.getContext('2d')
        const scale = size / Math.max(bitmap.width, bitmap.height)
        const w = Math.max(1, Math.round(bitmap.width * scale)),
          h = Math.max(1, Math.round(bitmap.height * scale))
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(bitmap, Math.floor((size - w) / 2), Math.floor((size - h) / 2), w, h)
        sizes.set(size, await surface.convertToBlob({ type: 'image/png' }))
      }
      const png = sizes.get(size)
      blocks.push(header(type, png.size + 8), png)
      total += png.size + 8
    }
    return new Blob([header('icns', total), ...blocks], { type: 'image/icns' })
  } finally {
    bitmap.close()
    surface.width = surface.height = 0
  }
}
