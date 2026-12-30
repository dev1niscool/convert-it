// Inspect the central directory without inflating document parts.
export async function checkContainer(file) {
  const { unzipSync } = await import('./vendor/fflate.js')
  let count = 0,
    total = 0
  unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(entry) {
      total += entry.originalSize
      if (++count > 4000 || total > 64 * 1024 ** 2)
        throw Error('The expanded document is too large.')
      return false
    },
  })
  if (!count) throw Error('No document parts were found.')
}
