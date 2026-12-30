import engine from './vendor/archive/archive.js'
import { archives, streams } from './archive-formats.js'

export async function repack({ file, ext, to }) {
  const comics = { cbz: 'zip', cb7: '7z', cbt: 'tar' }
  const type = Object.hasOwn(comics, to) ? comics[to] : to
  if (!Object.hasOwn(archives, type)) throw Error('Unsupported archive output.')
  const [format, filter = ''] = archives[type]
  const raw = streams.includes(ext) ? file.name.slice(0, -ext.length - 1) || 'data' : ''
  const module = await engine()
  const input = module._malloc(file.size)
  if (!input) throw Error('Not enough memory to process this archive.')
  try {
    module.HEAPU8.set(new Uint8Array(await file.arrayBuffer()), input)
    postMessage({ progress: 0.2 })
    const convert = module.cwrap('repack', 'string', [
      'number',
      'number',
      'string',
      'string',
      'string',
    ])
    const error = convert(input, file.size, format, filter, raw)
    if (error) throw Error(error)
    const start = module._output_pointer(),
      length = module._output_size()
    return new Blob([module.HEAPU8.subarray(start, start + length)], {
      type: 'application/octet-stream',
    })
  } finally {
    module._free(input)
  }
}
