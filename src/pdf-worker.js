import {
  PDFDocument,
  PDFObjectCopier,
  PDFArray,
  decodePDFRawStream,
  PDFName,
  PDFRawStream,
  PDFDict,
  StandardFonts,
} from './vendor/pdf-lib.js'
import { decodePixels } from './pdf-pixels.js'
import { resize, canvas, encode } from './images.js'
const name = PDFName.of
const report = (progress) => postMessage({ progress })

async function read(file, index = 0) {
  try {
    const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false })
    if (!doc.getPageCount()) throw Error()
    return doc
  } catch (e) {
    if (/encrypt/i.test(e.message))
      throw Object.assign(Error('This PDF requires a password.'), { lockedIndex: index })
    throw Error('Could not read this PDF. Check that it is a valid document.')
  }
}

// Remove automatic actions and dangerous action dictionaries in rewritten documents.
// This is defense in depth, not a general PDF sanitizer.
function removeActions(doc) {
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    const dict = obj instanceof PDFRawStream ? obj.dict : obj
    if (!(dict instanceof PDFDict)) continue
    for (const key of [
      'OpenAction',
      'AA',
      'JS',
      'JavaScript',
      'RichMediaContent',
      'EmbeddedFiles',
      'XFA',
    ])
      dict.delete(name(key))
    const kind = String(dict.get(name('S')))
    if (
      ['/JavaScript', '/Launch', '/SubmitForm', '/ImportData', '/GoToR', '/Rendition'].includes(
        kind,
      )
    )
      dict.delete(name('S'))
    const action = dict.lookup(name('A'))
    if (action instanceof PDFDict && !['/URI', '/GoTo'].includes(String(action.get(name('S')))))
      dict.delete(name('A'))
  }
}
async function merge(files) {
  const result = await PDFDocument.create()
  for (const [i, file] of files.entries()) {
    const source = await read(file, i)
    if (source.catalog.has(name('AcroForm'))) {
      try {
        source.getForm().flatten({ updateFieldAppearances: false })
      } catch {
        throw Error('This PDF has a form that cannot be merged. Print it to PDF first.')
      }
    }
    const pages = await result.copyPages(source, source.getPageIndices())
    for (const page of pages) result.addPage(page)
    report((i + 1) / files.length)
  }
  removeActions(result)
  return result.save()
}
async function jpegSurface(bytes, w, h, width, height) {
  // Ask the browser to scale while decoding, before allocating a canvas.
  const blob = new Blob([bytes], { type: 'image/jpeg' })
  const options = { imageOrientation: 'none', colorSpaceConversion: 'none' }
  // Some engines use nearest-neighbor even when asked for a high quality
  // bitmap. Keep a small intermediate for a smoothed final draw.
  const factor = Math.min(2, w / width, h / height)
  const resizeWidth = Math.round(width * factor),
    resizeHeight = Math.round(height * factor)
  const img = await createImageBitmap(blob, {
    ...options,
    resizeWidth,
    resizeHeight,
    resizeQuality: 'high',
  })
  try {
    // Browsers without resize support may return the full-size bitmap.
    if (!(
      (img.width === w && img.height === h) ||
      (img.width === resizeWidth && img.height === resizeHeight)
    ))
      throw Error('Unexpected JPEG dimensions')
    const out = canvas(width, height)
    const ctx = out.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, width, height)
    return out
  } finally {
    img.close()
  }
}

const presets = { minimal: [2500, 0.88], standard: [1580, 0.67], extreme: [900, 0.36] }
// For JPEG 2000, non-RGB scans and unusual sample mappings, render only the
// embedded image. The original page, text, links and masks stay in the PDF.
async function isolatedImage(doc, obj, width, height, quality) {
  const sample = await PDFDocument.create()
  const sheet = sample.addPage([width, height])
  const context = sample.context
  const copier = PDFObjectCopier.for(doc.context, context)
  const attrs = context.obj({ Type: 'XObject', Subtype: 'Image' })
  for (const key of [
    'Width',
    'Height',
    'BitsPerComponent',
    'ColorSpace',
    'Filter',
    'Decode',
    'DecodeParms',
    'Intent',
    'Interpolate',
  ]) {
    const value = obj.dict.get(name(key))
    if (value) attrs.set(name(key), copier.copy(value))
  }
  const image = context.register(PDFRawStream.of(attrs, obj.getContents()))
  sheet.node.setXObject(name('Scan'), image)
  sheet.node.addContentStream(
    context.register(context.flateStream(`q ${width} 0 0 ${height} 0 0 cm /Scan Do Q`)),
  )
  const pdf = await sample.save({ useObjectStreams: false })
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = ({ data }) => {
      port1.close()
      resolve(data)
    }
    postMessage({ image: pdf, quality, port: port2 }, [pdf.buffer, port2])
  })
}

async function directImage(doc, obj, { w, h, width, height, rgb, filter, chain, q }) {
  const get = (k) => obj.dict.lookup(name(k))
  // Some PDF producers explicitly write the default sample mapping.
  const decode = get('Decode')
  if (
    decode &&
    (!(decode instanceof PDFArray) ||
      decode.size() !== (rgb ? 6 : 2) ||
      decode.asArray().some((v, i) => v.asNumber?.() !== i % 2))
  )
    return
  let params = get('DecodeParms')
  if (params instanceof PDFArray) params = params.lookup(params.size() - 1)
  if (
    filter === '/DCTDecode' &&
    params instanceof PDFDict &&
    (!params.keys().length || (rgb && params.lookup(name('ColorTransform'))?.asNumber() === 1))
  )
    params = null

  let predict = false
  if (params) {
    if (filter !== '/FlateDecode' || !(params instanceof PDFDict)) return
    const method = params.lookup(name('Predictor'))?.asNumber() ?? 1
    if (method !== 1) {
      if (method < 10 || method > 15) return
      if (
        (params.lookup(name('Columns'))?.asNumber() ?? 1) !== w ||
        (params.lookup(name('Colors'))?.asNumber() ?? 1) !== (rgb ? 3 : 1) ||
        (params.lookup(name('BitsPerComponent'))?.asNumber() ?? 8) !== 8
      )
        return
      predict = true
    }
  }
  let bytes = obj.getContents()
  if (chain.length === 2 && String(chain[0]) === '/ASCII85Decode') {
    const wrapped = doc.context.stream(bytes, { Filter: 'ASCII85Decode' })
    bytes = decodePDFRawStream(wrapped).decode()
  } else if (chain.length !== 1) return
  let surface
  if (filter === '/DCTDecode') surface = await jpegSurface(bytes, w, h, width, height)
  else if (filter === '/FlateDecode') {
    const pixels = await decodePixels(bytes, w, h, rgb, predict, width, height)
    surface = canvas(width, height)
    surface.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0)
  } else return
  try {
    return await encode(surface, 'jpg', q)
  } finally {
    surface.width = surface.height = 0
  }
}

async function downsample(doc, ref, obj, level) {
  const dict = obj.dict
  const get = (k) => dict.lookup(name(k))
  const w = get('Width')?.asNumber(),
    h = get('Height')?.asNumber()
  const colorSpace = get('ColorSpace')
  const space = colorSpace instanceof PDFArray ? String(colorSpace.lookup(0)) : String(colorSpace)
  // Named color spaces can depend on page resources, which are unavailable
  // in an isolated image. Do not guess how to interpret those samples.
  if (
    colorSpace &&
    ![
      '/DeviceGray',
      '/DeviceRGB',
      '/DeviceCMYK',
      '/ICCBased',
      '/CalGray',
      '/CalRGB',
      '/Lab',
    ].includes(space)
  )
    return
  // A three-component ICC profile can stay attached to the replacement RGB JPEG.
  // Use the PDF renderer for more complex color spaces and transforms.
  const profiledRGB =
    colorSpace instanceof PDFArray &&
    colorSpace.lookup(0) === name('ICCBased') &&
    colorSpace.lookup(1)?.dict?.lookup(name('N'))?.asNumber() === 3
  const rgb = space === '/DeviceRGB' || profiledRGB
  // An independent soft mask maps to the same unit square, regardless of
  // image resolution. Preserve its original reference and samples. Matte
  // colors and color-key masks would require special treatment.
  const mask = get('SMask')
  if (
    mask &&
    (!(mask instanceof PDFRawStream) ||
      mask.dict.has(name('Matte')) ||
      mask.dict.lookup(name('ColorSpace')) !== name('DeviceGray'))
  )
    return
  const filters = get('Filter')
  const chain = filters instanceof PDFArray ? filters.asArray() : [filters]
  const filter = String(chain.at(-1))
  if (
    !Number.isSafeInteger(w) ||
    !Number.isSafeInteger(h) ||
    w < 1 ||
    h < 1 ||
    w > 65535 ||
    h > 65535 ||
    w * h > 100e6 ||
    w * h < 4096 ||
    !['/DCTDecode', '/FlateDecode', '/JPXDecode'].includes(filter) ||
    ['Mask', 'Alternates', 'SMaskInData', 'F'].some((k) => dict.has(name(k))) ||
    (filter !== '/JPXDecode' && get('BitsPerComponent')?.asNumber() !== 8)
  )
    return
  if (get('ImageMask')?.asBoolean()) return
  const [limit, q] = presets[level]
  const scale = Math.min(1, limit / Math.max(w, h))
  const width = Math.min(limit, Math.ceil(w * scale)),
    height = Math.min(limit, Math.ceil(h * scale))
  let jpg,
    keepProfile = false
  if (
    (rgb || space === '/DeviceGray') &&
    filter !== '/JPXDecode' &&
    typeof OffscreenCanvas !== 'undefined'
  ) {
    try {
      jpg = await directImage(doc, obj, { w, h, width, height, rgb, filter, chain, q })
      keepProfile = !!jpg && profiledRGB
    } catch {
      /* The browser's native decoder may reject this encoding. */
    }
  }
  if (!jpg && level === 'extreme' && obj.getContentsSize() >= 16384) {
    jpg = await isolatedImage(doc, obj, width, height, q)
  }
  if (!jpg || jpg.size >= obj.getContentsSize()) return
  // Retain interpolation, soft masks, tagging and other image metadata.
  const output = dict.clone()
  for (const k of ['Decode', 'DecodeParms', 'DL']) output.delete(name(k))
  output.set(name('Width'), doc.context.obj(width))
  output.set(name('Height'), doc.context.obj(height))
  output.set(name('Filter'), name('DCTDecode'))
  output.set(name('BitsPerComponent'), doc.context.obj(8))
  if (!keepProfile) output.set(name('ColorSpace'), name('DeviceRGB'))
  doc.context.assign(ref, PDFRawStream.of(output, new Uint8Array(await jpg.arrayBuffer())))
}
async function compress(file, level) {
  const doc = await read(file)
  const images = doc.context
    .enumerateIndirectObjects()
    .filter(
      ([, obj]) => obj instanceof PDFRawStream && obj.dict.get(name('Subtype')) === name('Image'),
    )
  const masks = new Set(
    images.flatMap(([, o]) => ['SMask', 'Mask'].map((k) => o.dict.get(name(k)))),
  )
  for (const [i, [ref, obj]] of images.entries()) {
    if (!masks.has(ref)) {
      try {
        await downsample(doc, ref, obj, level)
      } catch {
        /* Leave unknown encodings unchanged. */
      }
    }
    report((i + 1) / (images.length + 1))
  }
  removeActions(doc)
  return doc.save({ useObjectStreams: true })
}
async function pictures(files) {
  const doc = await PDFDocument.create()
  for (const [i, entry] of files.entries()) {
    const { file, width, height } = entry
    let picture
    if (width || entry.jpeg) picture = await doc.embedJpg(await file.arrayBuffer())
    else {
      const img = await createImageBitmap(file)
      const surface = resize(img, Infinity, false)
      img.close()
      picture = await doc.embedPng(await (await encode(surface, 'png')).arrayBuffer())
    }
    const w = width || picture.width * 0.75,
      h = height || picture.height * 0.75
    doc.addPage([w, h]).drawImage(picture, { x: 0, y: 0, width: w, height: h })
    report((i + 1) / files.length)
  }
  return doc.save()
}
async function textPdf(text) {
  if (text.length > 1000000) throw Error('This text is too long for PDF conversion.')
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Courier)
  const lines = []
  for (const line of text.replaceAll('\t', '    ').split(/\r\n?|\n/)) {
    lines.push(...(line.match(/.{1,80}/gu) || ['']))
  }
  for (let i = 0; i < lines.length; i += 46) {
    const part = lines.slice(i, i + 46)
    const page = doc.addPage([612, 792])
    try {
      const body = part.join('\n')
      font.encodeText(part.join(''))
      page.drawText(body, { font, size: 11, lineHeight: 15, x: 40, y: 742 })
    } catch {
      const c = canvas(1224, 1584),
        ctx = c.getContext('2d')
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, 1224, 1584)
      ctx.fillStyle = 'black'
      ctx.font = '22px monospace'
      part.forEach((line, j) => ctx.fillText(line, 80, 100 + j * 30, 1064))
      page.drawImage(await doc.embedPng(await (await encode(c, 'png')).arrayBuffer()), {
        width: 612,
        height: 792,
      })
    }
  }
  return doc.save()
}
self.onmessage = async ({ data: { task, files, level, text } }) => {
  try {
    let result
    if (task === 'compress') result = await compress(files[0], level)
    if (task === 'merge') result = await merge(files)
    if (task === 'pictures') result = await pictures(files)
    if (task === 'text') result = await textPdf(text)
    postMessage({ result }, [result.buffer])
  } catch (error) {
    postMessage({ error: error.message, lockedIndex: error.lockedIndex })
  }
}
