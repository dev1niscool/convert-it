import { compression, encoded, originalExtension } from './archive-formats.js'
import { formats, uniqueName } from './formats.js'
import { pdfImages, photoOutputs } from './image-formats.js'
import { imageConvert, rasterizeSvg } from './images.js'

function worker(job, signal, progress, engine = 'pdf') {
  const media = engine === 'media'
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const qpdf = ['open', 'restore', 'protect', 'optimize'].includes(job.task)
    const thread = qpdf
      ? new Worker('./qpdf-worker.js')
      : engine === 'tracker'
        ? new Worker('./tracker-worker.js')
        : media
          ? new Worker('./media-worker.js')
          : engine === 'file'
            ? new Worker('./file-worker.js', { type: 'module' })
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
          result instanceof Blob
            ? result
            : new Blob([result], { type: media ? 'application/octet-stream' : 'application/pdf' }),
        )
    }
    signal.addEventListener('abort', cancel, { once: true })
    thread.onmessage = ({ data }) => {
      if (job.task === 'compress' && data.port) {
        renderImage(data, signal)
      } else if (data.progress != null) progress(data.progress)
      else end(data.result, data.error, data)
    }
    thread.onerror = () =>
      end(null, 'Could not load the conversion engine. Refresh the page and try again.')
    thread.postMessage(job)
  })
}
export async function bundle(items) {
  if (items.reduce((total, i) => total + i.blob.size, 0) > 400 * 1024 * 1024)
    throw Error('This ZIP would exceed 400 MiB. Download files separately or use smaller batches.')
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
async function readPDF(
  file,
  signal,
  visit,
  { firstOnly = false, ask, portable = false, compressing = false } = {},
) {
  signal.throwIfAborted()
  const lib = await import('./vendor/build/pdf.min.mjs')
  const base = new URL('./vendor/', import.meta.url).href
  lib.GlobalWorkerOptions.workerSrc = base + 'build/pdf.worker.min.mjs'
  const job = lib.getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false,
    enableXfa: false,
    isOffscreenCanvasSupported: !portable && typeof OffscreenCanvas !== 'undefined',
    ...(portable ? { isImageDecoderSupported: false } : {}),
    ...(compressing ? { canvasMaxAreaInBytes: 16 * 1024 * 1024, stopAtErrors: true } : {}),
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
      try {
        const more = await visit(page, n, doc.numPages)
        if (firstOnly || more === false) break
      } finally {
        page.cleanup()
      }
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
async function render(page, limit, scale, to, imageQuality) {
  const { width, height } = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(scale, limit / Math.max(width, height)) })
  const c = document.createElement('canvas')
  c.width = Math.ceil(viewport.width)
  c.height = Math.ceil(viewport.height)
  try {
    const singleImage = imageQuality !== undefined
    const ctx = c.getContext('2d', { alpha: singleImage })
    if (!ctx) throw Error('Not enough memory to render this page.')
    const background = singleImage ? 'rgba(0,0,0,0)' : 'white'
    await page.render({ canvas: c, canvasContext: ctx, viewport, background }).promise
    // A missing decoder can otherwise leave a blank replacement image.
    if (singleImage && ctx.getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] !== 255)
      throw Error('Could not render this image.')

    // Encode the rendered canvas directly. A second, offscreen canvas can
    // exceed Safari's memory budget and isn't available in every browser.
    const type = to && to !== 'jpg' ? 'image/' + to : 'image/jpeg'
    const file = await new Promise((resolve) =>
      c.toBlob(resolve, type, imageQuality ?? (to ? 0.93 : 0.34)),
    )
    if (!file?.size || file.type !== type) throw Error('Could not encode this page.')
    return { file, width, height }
  } finally {
    c.width = c.height = 0
  }
}

// Only one isolated image is requested at a time by the compression worker.
// Return null on failure so the worker leaves that image unchanged.
async function renderImage({ image, quality, port }, signal) {
  let result = null
  try {
    await readPDF(
      new Blob([image]),
      signal,
      async (page) => {
        result = (await render(page, 2500, 1, 'jpg', quality)).file
      },
      { compressing: true, firstOnly: true },
    )
  } catch {
    result = null
  } finally {
    port.postMessage(result)
    port.close()
  }
}

async function flatten(file, signal, progress, ceiling, portable) {
  const pages = []
  let size = 0
  await readPDF(
    file,
    signal,
    async (page, n, count) => {
      const rendered = await render(page, 1050, 1.12)
      size += rendered.file.size
      if (size >= ceiling) return false
      pages.push(rendered)
      progress(0.45 + (0.45 * n) / count)
    },
    { portable, compressing: true },
  )
  if (size >= ceiling) return null
  return worker({ task: 'pictures', files: pages }, signal, (p) => progress(0.9 + 0.1 * p))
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
async function compress(source, level, signal, progress, ask) {
  const extreme = level === 'extreme'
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
    progress(0.45)
  }
  let best = compact.size < file.size ? compact : null,
    flattened = false
  let renderFailed = false
  if (extreme) {
    // Retry without accelerated decoding if a browser rejects a large scan.
    // Never publish a partial PDF or hide a rendering error as a tiny win.
    for (const portable of [false, true]) {
      try {
        const ceiling = (best || file).size
        const flat = await flatten(file, signal, progress, ceiling, portable)
        if (flat && flat.size < ceiling) {
          best = flat
          flattened = true
        }
        break
      } catch {
        signal.throwIfAborted()
        if (portable) renderFailed = true
      }
    }
  }
  const protectedInput = password !== undefined
  if (protectedInput) {
    const restored = await worker({ task: 'restore', file: best || file, source, password }, signal)
    best = restored.size < source.size ? restored : null
  }
  progress(1)
  const percent = best ? 100 * (1 - best.size / source.size) : 0
  const warning = renderFailed
    ? 'Could not render all pages for Extreme compression. Try again in an updated browser.'
    : ''
  if (percent < 0.1) {
    if (renderFailed) throw Error(warning)
    return { blob: source, note: 'No meaningful reduction · Original kept', unchanged: true }
  }
  const note =
    (percent >= 99.95 ? '>99.9' : percent.toFixed(1)) +
    '% smaller' +
    (flattened ? ' · Flattened' : '') +
    (protectedInput ? ' · Password protected' : '')
  return { blob: best, note, warning }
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
  if (mode === 'compress') {
    const result = await compress(file, level, signal, progress, options.ask)
    return { ...result, name: result.unchanged ? file.name : base + '-compressed.pdf' }
  }
  if (!outputs.includes(to)) throw Error('Unsupported output format.')
  const wrap = Object.hasOwn(compression, to)
  const sourceName = wrap || (encoded.includes(to) && !encoded.includes(ext)) ? file.name : base
  const restored = originalExtension(file.name)
  const name = restored === to ? base : sourceName + '.' + to
  let blob
  if (wrap || ['Archives', 'Comic archives', 'Compressed files'].includes(category)) {
    if (wrap && file.size > 128 * 1024 ** 2)
      throw Error('Single-file compression supports files up to 128 MiB.')
    const operation = wrap
      ? 'wrap'
      : category === 'Compressed files' && (to === 'bin' || to === restored)
        ? 'unwrap'
        : 'repack'
    blob = await worker({ task: 'archive', file, ext, to, operation }, signal, progress, 'file')
  } else if (encoded.includes(to) || encoded.includes(ext)) {
    blob = await worker({ task: 'bytes', file, ext, to }, signal, progress, 'file')
  } else if (category === '3D models') {
    blob = await worker({ task: 'mesh', file, ext, to }, signal, progress, 'file')
  } else if (category === 'Fonts') {
    blob = await worker({ task: 'font', file, ext, to }, signal, progress, 'file')
  } else if (['Data', 'Spreadsheets'].includes(category)) {
    const converted = await worker(
      {
        task: 'data',
        file,
        ext,
        to: to === 'pdf' ? 'txt' : to,
        spreadsheet: category === 'Spreadsheets',
      },
      signal,
      progress,
      'file',
    )
    blob =
      to === 'pdf'
        ? await worker({ task: 'text', text: await converted.text() }, signal, progress)
        : converted
  } else if (category === 'Tracker modules') {
    const pcm = await worker(
      { file },
      signal,
      (p) => progress(to === 'wav' ? p : p * 0.5),
      'tracker',
    )
    blob =
      to === 'wav'
        ? pcm
        : await worker(
            { file: pcm, ext: 'wav', to },
            signal,
            (p) => progress(0.5 + p * 0.5),
            'media',
          )
  } else if (category === 'Video' && photoOutputs.includes(to)) {
    const frame = await worker({ file, ext, to: 'png' }, signal, (p) => progress(0.55 * p), 'media')
    blob = await worker(
      { task: 'encodePhoto', file: frame },
      signal,
      (p) => progress(0.55 + 0.45 * p),
      'file',
    )
  } else if (
    ['Audio', 'Video', 'Subtitles'].includes(category) ||
    (['gif', 'apng'].includes(ext) && ['mp4', 'webm', 'mov', 'mkv', 'avi'].includes(to))
  ) {
    blob = await worker({ file, ext, to }, signal, progress, 'media')
  } else if (category === 'Images') {
    // Convert packaged images and special codecs to a single raster before
    // handing the pixels to another encoder. The original filename stays intact.
    let input = ext
    if (['svg', 'svgz'].includes(ext)) {
      file = await rasterizeSvg(file, ext === 'svgz', signal)
      input = 'png'
    } else if (['kra', 'ora', 'icns'].includes(ext)) {
      file = await worker({ task: 'unpackImage', file, ext }, signal, progress, 'file')
      input = file.type === 'image/jp2' ? 'jp2' : 'png'
    } else if (['jls', 'xwd'].includes(ext)) {
      file = await worker({ file, ext, to: 'png' }, signal, progress, 'media')
      input = 'png'
    }
    const bitmap = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'].includes(input)
    const advanced = (target) =>
      worker({ task: 'image', file, ext: input, to: target }, signal, progress, 'file')
    if (photoOutputs.includes(to) || to === 'icns') {
      const image = bitmap ? file : await advanced('png')
      const task = to === 'icns' ? 'icon' : 'encodePhoto'
      blob = await worker({ task, file: image }, signal, progress, 'file')
    } else if (['jls', 'xwd'].includes(to)) {
      const image = input === 'png' ? file : await advanced('png')
      blob = await worker({ file: image, ext: 'png', to }, signal, progress, 'media')
    } else if (to === 'svgz') {
      const svg = await advanced('svg')
      blob = await new Response(svg.stream().pipeThrough(new CompressionStream('gzip'))).blob()
    } else if (to === 'jpeg' || to === 'tif') {
      blob = await advanced(to === 'jpeg' ? 'jpg' : 'tiff')
    } else if (to === 'pdf') {
      let image = file,
        jpeg = false
      if (!bitmap) {
        jpeg = ['heic', 'heif', 'heics', 'heifs', 'hif', 'jpe', 'jfif'].includes(ext)
        image = await advanced(jpeg ? 'jpg' : 'png')
      }
      blob = await worker({ task: 'pictures', files: [{ file: image, jpeg }] }, signal, progress)
    } else if (input === 'png' && to === 'png') blob = file
    else if (bitmap && ['jpg', 'png', 'webp', 'bmp', 'ico'].includes(to)) {
      try {
        blob = await imageConvert(file, to)
      } catch {
        signal.throwIfAborted()
        blob = await advanced(to)
      }
    } else blob = await advanced(to)
  } else if (
    ['Documents', 'Bibliographies', 'Source code'].includes(category) &&
    !(ext === 'txt' && ['docx', 'pdf'].includes(to)) &&
    !(ext === 'docx' && ['txt', 'pdf'].includes(to)) &&
    !(category === 'Source code' && ['txt', 'pdf'].includes(to))
  ) {
    const textPdf = to === 'pdf'
    const converted = await worker(
      { task: 'document', file, ext, to: textPdf ? 'txt' : to },
      signal,
      (p) => progress(p * (textPdf ? 0.7 : 1)),
      'file',
    )
    blob = textPdf
      ? await worker({ task: 'text', text: await converted.text() }, signal, (p) =>
          progress(0.7 + 0.3 * p),
        )
      : converted
  } else if (ext === 'pdf' && pdfImages.includes(to)) {
    const pages = []
    let total = 0
    await readPDF(
      file,
      signal,
      async (page, n, count) => {
        // Use a lossless intermediate for formats canvas cannot export.
        const { file: pixels } = await render(page, 4096, 2, to === 'jpg' ? 'jpg' : 'png')
        let image = pixels
        if (!['jpg', 'png'].includes(to)) {
          const task = photoOutputs.includes(to) ? 'encodePhoto' : 'image'
          image = await worker(
            { task, file: pixels, ext: 'png', to },
            signal,
            (part) => progress((n - 1 + part) / count),
            'file',
          )
        }
        total += image.size
        if (count > 1 && total > 400 * 1024 ** 2)
          throw Error('These page images would exceed the ZIP limit of 400 MiB. Try JPG or HEIC.')
        pages.push({
          name: base + '-' + String(n).padStart(String(count).length, '0') + '.' + to,
          blob: image,
        })
        progress(n / count)
      },
      { ask: options.ask },
    )
    if (pages.length > 1) return { name: base + '-' + to + '.zip', blob: await bundle(pages) }
    blob = pages[0].blob
  } else {
    const text = await getText(file, ext, signal, progress, options.ask)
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
