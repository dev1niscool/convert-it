import { formats, dataConvert, uniqueName } from './formats.js'
import { canvas, encode, imageConvert } from './images.js'

function worker(job, signal, progress, media = false) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const qpdf = ['open', 'restore', 'protect', 'optimize'].includes(job.task)
    const thread = qpdf
      ? new Worker('./qpdf-worker.js')
      : media
        ? new Worker('./media-worker.js')
        : new Worker('./pdf-worker.js', { type: 'module' })
    const cancel = () => end(null, 'Processing cancelled.')
    const timeout = setTimeout(
      () => end(null, 'This file took too long. Try a smaller one.'),
      media ? 1800000 : 180000,
    )
    function end(result, error, details = {}) {
      clearTimeout(timeout)
      signal.removeEventListener('abort', cancel)
      thread.terminate()
      if (error)
        reject(
          Object.assign(Error(error), {
            lockedIndex: details.lockedIndex,
            invalidPassword: details.invalidPassword,
          }),
        )
      else
        resolve(
          new Blob([result], { type: media ? 'application/octet-stream' : 'application/pdf' }),
        )
    }
    signal.addEventListener('abort', cancel, { once: true })
    thread.onmessage = ({ data }) => {
      if (data.progress != null) progress(data.progress)
      else end(data.result, data.error, data)
    }
    thread.onerror = () =>
      end(null, 'Could not load the conversion engine. Refresh the page and try again.')
    thread.postMessage(job)
  })
}
export async function bundle(items) {
  if (items.reduce((total, i) => total + i.blob.size, 0) > 400 * 1024 * 1024)
    throw Error('This ZIP would exceed 400 MB. Download files separately or use smaller batches.')
  const { zipSync } = await import('./vendor/fflate.js')
  const entries = Object.create(null),
    names = new Set()
  for (const { name, blob } of items) {
    entries[uniqueName(name.replace(/[\\/:]/g, '_'), names)] = new Uint8Array(
      await blob.arrayBuffer(),
    )
  }
  return new Blob([zipSync(entries, { level: 0 })], { type: 'application/zip' })
}
async function readPDF(file, signal, visit, { firstOnly = false, ask } = {}) {
  signal.throwIfAborted()
  const lib = await import('./vendor/build/pdf.min.mjs')
  const base = new URL('./vendor/', import.meta.url).href
  lib.GlobalWorkerOptions.workerSrc = base + 'build/pdf.worker.min.mjs'
  const job = lib.getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false,
    enableXfa: false,
    cMapUrl: base + 'cmaps/',
    standardFontDataUrl: base + 'standard_fonts/',
    wasmUrl: base + 'wasm/',
    iccUrl: base + 'iccs/',
  })
  let cancelled = false
  if (ask)
    job.onPassword = async (update, reason) => {
      try {
        const password = await ask(file.name, reason === lib.PasswordResponses.INCORRECT_PASSWORD)
        update(password)
      } catch (error) {
        cancelled = true
        update(error)
      }
    }
  const cancel = () => job.destroy()
  signal.addEventListener('abort', cancel, { once: true })
  try {
    signal.throwIfAborted()
    const doc = await job.promise
    for (let n = 1; n <= doc.numPages; n++) {
      signal.throwIfAborted()
      const page = await doc.getPage(n)
      await visit(page, n, doc.numPages)
      page.cleanup()
      if (firstOnly) break
    }
  } catch (e) {
    if (cancelled) throw Error('Password entry cancelled.')
    if (e.name === 'PasswordException')
      throw Object.assign(Error('This PDF requires a password.'), { lockedIndex: 0 })
    throw e
  } finally {
    signal.removeEventListener('abort', cancel)
    await job.destroy()
  }
}
async function render(page, limit, scale, to) {
  const { width, height } = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(scale, limit / Math.max(width, height)) })
  const c = document.createElement('canvas')
  c.width = Math.ceil(viewport.width)
  c.height = Math.ceil(viewport.height)
  await page.render({ canvas: c, canvasContext: c.getContext('2d'), viewport }).promise
  const out = canvas(c.width, c.height)
  out.getContext('2d').drawImage(c, 0, 0)
  c.width = c.height = 0
  return { file: await encode(out, to || 'jpg', to ? 0.93 : 0.34), width, height }
}
// Retry only the specific document that requested authentication. Credentials
// and decrypted files stay scoped to this operation, outside the file queue.
async function openProtected(file, signal, ask) {
  let retry = false
  while (true) {
    signal.throwIfAborted()
    const password = await ask(file.name, retry)
    try {
      const opened = await worker({ task: 'open', file, password }, signal)
      return { file: new File([opened], file.name, { type: 'application/pdf' }), password }
    } catch (error) {
      if (!error.invalidPassword) throw error
      retry = true
    }
  }
}
async function compress(source, level, signal, progress, { keepText = true, ask }) {
  const extreme = level === 'extreme'
  const allowFlatten = extreme && !keepText
  const shrink = (file) =>
    worker({ task: 'compress', files: [file], level }, signal, (p) =>
      progress(p * (extreme ? 0.35 : 1)),
    )
  let file = source,
    password,
    compact
  try {
    compact = await shrink(file)
  } catch (error) {
    if (error.lockedIndex !== 0 || !ask) throw error
    const opened = await openProtected(source, signal, ask)
    file = opened.file
    password = opened.password
    compact = await shrink(file)
  }
  if (extreme) {
    // Recompress lossless streams and remove unreachable objects without
    // rendering pages. Keep the native text objects, font maps and vectors.
    try {
      const optimized = await worker({ task: 'optimize', file: compact }, signal)
      if (optimized.size < compact.size) compact = optimized
    } catch {
      signal.throwIfAborted()
    } // The native PDF is still a valid candidate.
    progress(allowFlatten ? 0.45 : 0.95)
  }
  let best = compact.size < file.size ? compact : null,
    flattened = false
  if (allowFlatten) {
    const pages = []
    let total = 0
    const cutoff = Error()
    try {
      await readPDF(file, signal, async (page, n, count) => {
        const rendered = await render(page, 1050, 1.12)
        total += rendered.file.size
        if (total >= (best || file).size) throw cutoff
        pages.push(rendered)
        progress(0.45 + (0.45 * n) / count)
      })
      const flat = await worker({ task: 'pictures', files: pages }, signal, (p) =>
        progress(0.9 + 0.1 * p),
      )
      if (flat.size < (best || file).size) {
        best = flat
        flattened = true
      }
    } catch (error) {
      signal.throwIfAborted()
      if (error !== cutoff && !best) throw error
    }
  }
  const protectedInput = password !== undefined
  if (protectedInput) {
    const restored = await worker({ task: 'restore', file: best || file, source, password }, signal)
    best = restored.size < source.size ? restored : null
  }
  progress(1)
  const percent = best ? 100 * (1 - best.size / source.size) : 0
  const note = best
    ? (percent < 0.05 ? '<0.1' : percent.toFixed(1)) +
      '% smaller' +
      (flattened ? ' · Flattened' : '')
    : 'Already optimized · Original kept'
  return { blob: best || source, note: note + (protectedInput ? ' · Password protected' : '') }
}
async function getText(file, ext, signal, progress, ask) {
  if (ext === 'pdf') {
    const pages = []
    await readPDF(
      file,
      signal,
      async (page, n, count) => {
        const content = await page.getTextContent()
        pages.push(
          content.items.map((item) => (item.str || '') + (item.hasEOL ? '\n' : '')).join(''),
        )
        progress(n / count)
      },
      { ask },
    )
    if (!pages.join('').trim()) throw Error('No selectable text found. Scanned PDFs need OCR.')
    return pages.join('\n\n')
  }
  if (ext === 'docx') {
    const { unzipSync, strFromU8 } = await import('./vendor/fflate.js')
    const key = 'word/document.xml'
    let seen = false
    const data = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter: (f) => {
        if (f.name !== key || seen) return false
        seen = true
        return f.originalSize < 16e6
      },
    })[key]
    if (!data) throw Error('This DOCX is too large or missing its document text.')
    const xml = strFromU8(data)
    if (/<!DOCTYPE/i.test(xml)) throw Error('Unsupported document structure.')
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    if (doc.querySelector('parsererror')) throw Error('Invalid Word document.')
    const lines = Array.from(doc.getElementsByTagNameNS('*', 'p'), (p) =>
      Array.from(p.getElementsByTagNameNS('*', 't'), (t) => t.textContent).join(''),
    )
    if (!lines.join('').trim()) throw Error('No text found in this document.')
    return lines.join('\n')
  }
  return file.text()
}
async function word(text) {
  const { strToU8, zipSync } = await import('./vendor/fflate.js')
  const body = text
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .split(/\r\n?|\n/)
    .map((s) => '<w:p><w:r><w:t xml:space="preserve">' + s + '</w:t></w:r></w:p>')
    .join('')
  return new Blob(
    [
      zipSync({
        '[Content_Types].xml': strToU8(
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
        ),
        '_rels/.rels': strToU8(
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        ),
        'word/document.xml': strToU8(
          '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
            body +
            '</w:body></w:document>',
        ),
      }),
    ],
    { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  )
}
export async function processFile({ file, to }, mode, level, signal, progress, options = {}) {
  const { category, ext, outputs } = formats(file.name)
  const base = file.name.slice(0, -1 - ext.length) || 'converted'
  if (mode === 'compress')
    return {
      ...(await compress(file, level, signal, progress, options)),
      name: base + '-compressed.pdf',
    }
  if (!outputs.includes(to)) throw Error('Unsupported output format.')
  const name = base + '.' + to
  let blob
  if (category === 'Audio' || category === 'Video') {
    blob = await worker({ file, ext, to }, signal, progress, true)
  } else if (category === 'Images') {
    blob =
      to === 'pdf'
        ? await worker({ task: 'pictures', files: [{ file }] }, signal, progress)
        : await imageConvert(file, to)
  } else if (ext === 'pdf' && ['png', 'jpg', 'webp'].includes(to)) {
    const pages = []
    await readPDF(
      file,
      signal,
      async (page, n, count) => {
        const rendered = await render(page, 4096, 2, to)
        pages.push({
          name: base + '-' + String(n).padStart(String(count).length, '0') + '.' + to,
          blob: rendered.file,
        })
        progress(n / count)
      },
      { ask: options.ask },
    )
    if (pages.length > 1) return { name: base + '-' + to + '.zip', blob: await bundle(pages) }
    blob = pages[0].blob
  } else {
    let text = await getText(file, ext, signal, progress, options.ask)
    if (category === 'Data') text = dataConvert(text, ext, to)
    if (to === 'pdf') blob = await worker({ task: 'text', text }, signal, progress)
    else if (to === 'docx') blob = await word(text)
    else blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
  }
  return { name, blob }
}
export async function merge(files, signal, progress, ask) {
  const inputs = [...files]
  const opened = new Set()
  let blob
  while (!blob) {
    try {
      blob = await worker({ task: 'merge', files: inputs }, signal, progress)
    } catch (error) {
      const i = error.lockedIndex
      if (!Number.isInteger(i) || opened.has(i) || !ask) throw error
      inputs[i] = (await openProtected(files[i], signal, ask)).file
      opened.add(i)
    }
  }
  if (opened.size) {
    const password = await ask('merged.pdf', false, true)
    blob = await worker({ task: 'protect', file: blob, password }, signal)
  }
  return { blob, protected: opened.size > 0 }
}
export async function preview(file, signal) {
  let result
  await readPDF(
    file,
    signal,
    async (page, n, count) => {
      const { file: image } = await render(page, 140, 1, 'jpg')
      result = { image, count }
    },
    { firstOnly: true },
  )
  return result
}
