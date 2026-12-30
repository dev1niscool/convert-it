import { checkContainer } from './containers.js'
import { createPandocInstance } from './vendor/pandoc.js'
import { citations, readers, source, writers } from './document-formats.js'

const mib = 1024 ** 2
const progress = (value) => postMessage({ progress: value })

async function load() {
  const response = await fetch('./vendor/pandoc.wasm.gz')
  if (!response.ok) throw Error('The document engine could not be loaded.')
  const payload = await response.blob()
  const prefix = new Uint8Array(await payload.slice(0, 2).arrayBuffer())
  // A static host may already have decompressed this response.
  const bytes =
    prefix[0] === 31 && prefix[1] === 139
      ? await new Response(
          payload.stream().pipeThrough(new DecompressionStream('gzip')),
        ).arrayBuffer()
      : await payload.arrayBuffer()
  return createPandocInstance(bytes)
}

// Only the Pandoc reader interprets markup. Drop raw instructions and active
// attributes from its intermediate document before invoking any writer.
function clean(value, pictures, depth = 0) {
  if (!value || typeof value !== 'object') return
  if (depth > 128) throw Error('Too many nested elements.')
  if (
    Array.isArray(value) &&
    value.length === 3 &&
    typeof value[0] === 'string' &&
    Array.isArray(value[1]) &&
    Array.isArray(value[2]) &&
    value[1].every((x) => typeof x === 'string') &&
    value[2].every(Array.isArray)
  ) {
    if (!/^[a-z0-9_-]{1,80}$/i.test(value[0])) value[0] = ''
    value[1] = value[1].filter((x) => /^[a-z0-9_+-]{1,50}$/i.test(x))
    value[2] = value[2].filter(
      ([key, size]) =>
        ['width', 'height'].includes(key) && /^\d+(\.\d+)?(in|cm|mm|%|px|pt)?$/.test(size),
    )
    return
  }
  if (value.t === 'RawBlock') {
    value.t = 'Plain'
    value.c = []
    return
  }
  if (value.t === 'RawInline') {
    value.t = 'Str'
    value.c = ''
    return
  }
  if (value.t === 'Link') {
    const [url] = value.c[2]
    if (!/^(https?:\/\/|mailto:|#)/i.test(url)) value.c[2] = ['', '']
  }
  if (value.t === 'Image') {
    const uri = pictures.get(value.c[2][0])
    if (uri) value.c[2] = [uri, '']
    else {
      value.t = 'Span'
      value.c = [['', [], []], value.c[1]]
    }
  }
  for (const item of Object.values(value)) clean(item, pictures, depth + 1)
}

async function embedded(files) {
  const out = new Map()
  let total = 0
  for (const [name, blob] of Object.entries(files)) {
    total += blob.size
    if (total > 16 * mib) throw Error('Too many embedded images.')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const mime =
      bytes[0] === 0x89 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71
        ? 'image/png'
        : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
          ? 'image/jpeg'
          : bytes[0] === 71 && bytes[1] === 73 && bytes[2] === 70
            ? 'image/gif'
            : ''
    if (!mime) continue
    let encoded = ''
    for (let i = 0; i < bytes.length; i += 24576)
      encoded += btoa(String.fromCharCode(...bytes.subarray(i, i + 24576)))
    out.set(name, 'data:' + mime + ';base64,' + encoded)
  }
  return out
}

async function literal(convert, file, language) {
  // Get the API version from this engine so text never has to be parsed as markup.
  const seed = await convert({ from: 'markdown', to: 'json', sandbox: true }, ' ')
  const doc = JSON.parse(seed.stdout)
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
  if (text.includes('\0')) throw Error('This file does not contain plain text.')
  if (language) doc.blocks = [{ t: 'CodeBlock', c: [['', [language], []], text] }]
  else doc.blocks = text.split(/\r?\n/).map((line) => ({ t: 'Para', c: [{ t: 'Str', c: line }] }))
  return doc
}

async function read(convert, file, ext, includeImages) {
  if (ext === 'txt' || Object.hasOwn(source, ext)) return literal(convert, file, source[ext])
  const path = 'input.' + ext
  const options = { from: readers[ext], to: 'json', sandbox: true, 'input-files': [path] }
  if (includeImages) options['extract-media'] = 'media'
  const result = await convert(options, null, { [path]: file })
  if (!result.stdout || result.stdout.length > 32 * mib) throw Error('Cannot read document.')
  const doc = JSON.parse(result.stdout)
  doc.meta = Object.fromEntries(
    Object.entries(doc.meta).filter(([key]) =>
      ['title', 'author', 'date', 'subtitle', 'lang'].includes(key),
    ),
  )
  const pictures = includeImages ? await embedded(result.mediaFiles) : new Map()
  clean(doc, pictures)
  return doc
}

export async function documentConvert({ file, ext, to }) {
  const isCitation = Object.hasOwn(citations, ext)
  if (!isCitation && !Object.hasOwn(writers, to)) throw Error('Unsupported document output.')
  if (['docx', 'odt', 'epub', 'pptx'].includes(ext)) {
    try {
      await checkContainer(file)
    } catch {
      throw Error('Use a valid, unencrypted document with up to 64 MiB of expanded content.')
    }
  }
  const { convert } = await load()
  progress(0.28)
  try {
    const name = 'result.' + to
    const opts = { sandbox: true, standalone: true, 'output-file': name, wrap: 'none' }
    let result
    if (isCitation) {
      if (!['bib', 'biblatex', 'csljson'].includes(to)) throw Error()
      result = await convert(
        { ...opts, from: citations[ext], to: citations[to] },
        await file.text(),
      )
    } else {
      const doc = await read(
        convert,
        file,
        ext,
        ['docx', 'odt', 'epub', 'pptx', 'html', 'rtf', 'fb2', 'ipynb'].includes(to),
      )
      progress(0.65)
      const from = JSON.stringify(doc)
      if (from.length > 48 * mib) throw Error()
      result = await convert({ ...opts, from: 'json', to: writers[to] }, from)
    }
    const blob = result.files[name]
    if (!blob?.size) throw Error()
    if (to === 'html') {
      const html = await blob.text()
      const policy =
        "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'\">"
      return new Blob([html.replace('<head>', '<head>' + policy)], {
        type: 'application/octet-stream',
      })
    }
    if (to === 'txt')
      return new Blob([(await blob.text()).replace(/\n$/, '')], { type: 'text/plain' })
    return blob
  } catch {
    throw Error('Could not convert this document. Check its file type, size and contents.')
  }
}
