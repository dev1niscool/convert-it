import createEncoder from './vendor/heic/heic.js'

// A HEIF image grid keeps peak encoder memory proportional to one tile,
// including for full-resolution phone photos. libheif records the exact crop.
export async function encodePhoto(file) {
  const image = await createImageBitmap(file)
  try {
    const { width, height } = image
    if (width * height > 64000000 || width > 32768 || height > 32768)
      throw Error('HEIC output supports images up to 64 megapixels and 32,768 pixels per side.')
    const columns = Math.ceil(width / 1024),
      rows = Math.ceil(height / 1024)
    const grid = columns * rows > 1
    const w = grid ? Math.ceil(width / columns / 8) * 8 : width
    const h = grid ? Math.ceil(height / rows / 8) * 8 : height
    const surface = new OffscreenCanvas(w, h)
    const ctx = surface.getContext('2d', { alpha: false, willReadFrequently: true })
    ctx.fillStyle = '#fff'
    ctx.imageSmoothingEnabled = false
    const module = await createEncoder()
    const run = (name, ...args) => {
      const result = module.cwrap(
        name,
        'string',
        args.map(() => 'number'),
      )(...args)
      if (result) throw Error('Could not encode this HEIC image. Try a smaller photo.')
    }
    run('begin_photo', width, height, columns, rows)
    const ptr = module._malloc(w * h * 4)
    if (!ptr) throw Error('Not enough memory for this photo.')
    try {
      for (let row = 0; row < rows; ++row) {
        for (let col = 0; col < columns; ++col) {
          const x = col * w,
            y = row * h,
            right = Math.min(width - x, w),
            bottom = Math.min(height - y, h)
          ctx.fillRect(0, 0, w, h)
          ctx.drawImage(image, x, y, right, bottom, 0, 0, right, bottom)
          // Replicate edge pixels so odd dimensions don't leave a white fringe.
          if (right < w)
            ctx.drawImage(surface, right - 1, 0, 1, bottom, right, 0, w - right, bottom)
          if (bottom < h) ctx.drawImage(surface, 0, bottom - 1, w, 1, 0, bottom, w, h - bottom)
          module.HEAPU8.set(ctx.getImageData(0, 0, w, h).data, ptr)
          run('encode_tile', ptr, w, h, col, row)
          postMessage({ progress: (row * columns + col + 1) / (rows * columns + 1) })
        }
      }
      run('finish_photo')
      const start = module._photo_bytes(),
        size = module._photo_length()
      return new Blob([module.HEAPU8.subarray(start, start + size)], { type: 'image/heic' })
    } finally {
      module._free(ptr)
    }
  } finally {
    image.close()
  }
}
