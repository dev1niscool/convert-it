import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { decodePixels } from '../src/pdf-pixels.js'

const compress = (values) => deflateSync(Uint8Array.from(values))
test('streamed scans reverse all five PNG filters before scaling', async () => {
  // Each filter reconstructs the row [20,40,60,80].
  const image = compress([
    0, 20, 40, 60, 80, 1, 20, 20, 20, 20, 2, 0, 0, 0, 0, 3, 10, 10, 10, 10, 4, 0, 0, 0, 0,
  ])
  const pixels = await decodePixels(image, 4, 5, false, true, 2, 2)
  assert.deepEqual(
    [...pixels],
    [30, 30, 30, 255, 70, 70, 70, 255, 30, 30, 30, 255, 70, 70, 70, 255],
  )
})
test('RGB scan rows can span decompression chunks without mixing color channels', async () => {
  const width = 41001
  const row = Buffer.alloc(width * 3)
  for (let x = 0; x < width; x++) row.set(x < 20500 ? [50, 100, 250] : [220, 90, 10], x * 3)
  const input = deflateSync(Buffer.concat([row, row, row]))
  const pixels = await decodePixels(input, width, 3, true, false, 2, 1)
  assert.deepEqual([...pixels], [50, 100, 250, 255, 220, 90, 10, 255])
})
test('incomplete rows, invalid predictors and data past the declared end are rejected', async () => {
  for (const bytes of [
    [0, 1],
    [5, 1, 2],
    [0, 1, 2, 0, 1, 2],
  ]) {
    await assert.rejects(decodePixels(compress(bytes), 2, 1, false, true, 1, 1))
  }
})
