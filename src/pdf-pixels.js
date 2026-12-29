// Undo PDF's PNG prediction one row at a time. A 48 MP RGB scan
// otherwise needs several full-size buffers before it can be reduced.
function unfilter(row, previous, channels, filter) {
  if (filter === 0) return
  if (filter > 4) throw Error('Invalid predictor')
  for (let i = 0; i < row.length; i++) {
    const a = i >= channels ? row[i - channels] : 0
    const b = previous[i]
    const c = i >= channels ? previous[i - channels] : 0
    if (filter === 1) row[i] += a
    if (filter === 2) row[i] += b
    if (filter === 3) row[i] += (a + b) >> 1
    if (filter === 4) {
      const p = a + b - c
      const da = Math.abs(p - a),
        db = Math.abs(p - b),
        dc = Math.abs(p - c)
      row[i] += da <= db && da <= dc ? a : db <= dc ? b : c
    }
  }
}

export async function decodePixels(raw, w, h, rgb, predict, width, height) {
  const channels = rgb ? 3 : 1
  const prefix = predict ? 1 : 0
  const stride = w * channels + prefix
  let line = new Uint8Array(stride),
    last = new Uint8Array(stride)
  const sums = new Uint32Array(width * channels)
  const data = new Uint8ClampedArray(width * height * 4)
  // Each destination pixel averages a rectangular group of source pixels.
  let y = 0,
    sourceY = 0,
    rows = 0
  function consume() {
    if (sourceY >= h) throw Error('Excess image data')
    const row = line.subarray(prefix)
    if (predict) unfilter(row, last.subarray(prefix), channels, line[0])
    sourceY++
    rows++
    const flush = sourceY === Math.floor(((y + 1) * h) / height)
    let input = 0
    for (let x = 0; x < width; x++) {
      const start = input
      const end = Math.floor(((x + 1) * w) / width) * channels
      const j = x * channels
      while (input < end) {
        sums[j] += row[input++]
        if (rgb) {
          sums[j + 1] += row[input++]
          sums[j + 2] += row[input++]
        }
      }
      if (flush) {
        const n = (rows * (end - start)) / channels
        const out = 4 * (y * width + x)
        data[out] = sums[j] / n
        data[out + 1] = sums[rgb ? j + 1 : j] / n
        data[out + 2] = sums[rgb ? j + 2 : j] / n
        data[out + 3] = 255
      }
    }
    if (flush) {
      sums.fill(0)
      rows = 0
      y++
    }
    ;[last, line] = [line, last]
  }
  const reader = new Blob([raw])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'))
    .getReader()
  let offset = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      for (let pos = 0; pos < value.length;) {
        const n = Math.min(stride - offset, value.length - pos)
        line.set(value.subarray(pos, pos + n), offset)
        offset += n
        pos += n
        if (offset === stride) {
          consume()
          offset = 0
        }
      }
    }
  } finally {
    await reader.cancel()
  }
  if (offset || sourceY !== h || y !== height) throw Error('Incomplete image data')
  return data
}
