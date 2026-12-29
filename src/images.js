export function canvas(w, h) {
  if (!Number.isFinite(w * h) || w <= 0 || h <= 0 || w > 16384 || h > 16384 || w * h > 40e6)
    throw Error('Image dimensions exceed the browser limit.')
  return new OffscreenCanvas(Math.ceil(w), Math.ceil(h))
}
export function resize(img, limit, white = true) {
  const scale = Math.min(1, limit / Math.max(img.width, img.height))
  const out = canvas(img.width * scale, img.height * scale)
  const ctx = out.getContext('2d')
  if (white) {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, out.width, out.height)
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, out.width, out.height)
  return out
}
export async function encode(surface, to, quality = 0.92) {
  const type = 'image/' + (to === 'jpg' ? 'jpeg' : to)
  const blob = await surface.convertToBlob({ type, quality })
  if (blob.type !== type)
    throw Error('This browser does not support ' + to.toUpperCase() + ' output.')
  return blob
}
export async function imageConvert(file, to) {
  const img = await createImageBitmap(file)
  const c = resize(img, to === 'ico' ? 256 : Infinity, to === 'jpg' || to === 'bmp')
  img.close()
  const { width: w, height: h } = c
  if (to === 'ico') {
    const png = await encode(c, 'png')
    const header = new DataView(new ArrayBuffer(22))
    header.setUint16(2, 1, true)
    header.setUint16(4, 1, true)
    header.setUint8(6, w)
    header.setUint8(7, h)
    header.setUint16(10, 1, true)
    header.setUint16(12, 32, true)
    header.setUint32(14, png.size, true)
    header.setUint32(18, 22, true)
    return new Blob([header.buffer, png], { type: 'image/x-icon' })
  }
  if (to === 'bmp') {
    const stride = (3 * w + 3) & ~3
    const bytes = new Uint8Array(54 + stride * h)
    const header = new DataView(bytes.buffer)
    bytes.set([66, 77])
    for (const [key, value] of [
      [2, bytes.length],
      [10, 54],
      [14, 40],
      [18, w],
      [22, h],
      [34, stride * h],
    ])
      header.setUint32(key, value, true)
    header.setUint16(26, 1, true)
    header.setUint16(28, 24, true)
    const pixels = c.getContext('2d').getImageData(0, 0, w, h).data
    for (let y = 0; y < h; y++) {
      let pos = 54 + stride * (h - y - 1)
      for (let x = 0; x < w; x++) {
        const i = 4 * (y * w + x)
        bytes[pos++] = pixels[i + 2]
        bytes[pos++] = pixels[i + 1]
        bytes[pos++] = pixels[i]
      }
    }
    return new Blob([bytes], { type: 'image/bmp' })
  }
  return encode(c, to)
}
