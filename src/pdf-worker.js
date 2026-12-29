import {
  PDFDocument,
  PDFArray,
  decodePDFRawStream,
  PDFName,
  PDFRawStream,
  PDFDict,
  StandardFonts,
} from './vendor/pdf-lib.js'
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
// Reverse PNG row prediction used by many PDF producers.
function undoPredictor(bytes, w, h, channels) {
  const step = w * channels
  const pixels = new Uint8Array(step * h)
  let offset = 0
  for (let row = 0; row < h; row++) {
    const filter = bytes[offset++]
    if (filter > 4) throw Error()
    for (let x = 0; x < step; x++) {
      const i = row * step + x
      const a = x >= channels ? pixels[i - channels] : 0
      const b = row ? pixels[i - step] : 0
      const c = row && x >= channels ? pixels[i - step - channels] : 0
      let delta = 0
      if (filter === 1) delta = a
      if (filter === 2) delta = b
      if (filter === 3) delta = (a + b) >> 1
      if (filter === 4) {
        const p = a + b - c
        const da = Math.abs(p - a),
          db = Math.abs(p - b),
          dc = Math.abs(p - c)
        delta = da <= db && da <= dc ? a : db <= dc ? b : c
      }
      pixels[i] = bytes[offset++] + delta
    }
  }
  return pixels
}
async function decodePixels(raw, w, h, rgb, predict) {
  const channels = rgb ? 3 : 1
  const length = w * h * channels + (predict ? h : 0)
  let bytes = new Uint8Array(length)
  const reader = new Blob([raw])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'))
    .getReader()
  let offset = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    if (offset + value.length > length) {
      await reader.cancel()
      throw Error()
    }
    bytes.set(value, offset)
    offset += value.length
  }
  if (offset !== length) throw Error()
  if (predict) bytes = undoPredictor(bytes, w, h, channels)
  const data = new ImageData(w, h)
  for (let i = 0, j = 0; i < data.data.length; i += 4) {
    data.data[i] = bytes[j++]
    data.data[i + 1] = rgb ? bytes[j++] : data.data[i]
    data.data[i + 2] = rgb ? bytes[j++] : data.data[i]
    data.data[i + 3] = 255
  }
  return createImageBitmap(data)
}
const presets = { minimal: [2500, 0.88], standard: [1580, 0.67], extreme: [900, 0.36] }
async function downsample(doc, ref, obj, level) {
  const dict = obj.dict
  const get = (k) => dict.lookup(name(k))
  const w = get('Width')?.asNumber(),
    h = get('Height')?.asNumber()
  const colorSpace = get('ColorSpace')
  const space = String(colorSpace)
  // A three-component ICC profile can stay attached to the replacement RGB JPEG.
  // Leave CMYK, indexed colors and unsupported profiles untouched.
  const profiledRGB =
    colorSpace instanceof PDFArray &&
    colorSpace.lookup(0) === name('ICCBased') &&
    colorSpace.lookup(1)?.dict?.lookup(name('N'))?.asNumber() === 3
  const rgb = space === '/DeviceRGB' || profiledRGB
  const filters = get('Filter')
  const chain = filters instanceof PDFArray ? filters.asArray() : [filters]
  const filter = String(chain.at(-1))
  if (
    !w ||
    !h ||
    w * h > 40e6 ||
    w * h < 4096 ||
    (!rgb && space !== '/DeviceGray') ||
    ['SMask', 'Mask', 'Decode', 'ImageMask', 'Alternates', 'SMaskInData'].some((k) =>
      dict.has(name(k)),
    ) ||
    get('BitsPerComponent')?.asNumber() !== 8
  )
    return
  const params = get('DecodeParms')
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
  let img
  if (filter === '/DCTDecode')
    img = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }), {
      imageOrientation: 'none',
      colorSpaceConversion: 'none',
    })
  else if (filter === '/FlateDecode') img = await decodePixels(bytes, w, h, rgb, predict)
  else return
  if (img.width !== w || img.height !== h) {
    img.close()
    return
  }
  const [limit, q] = presets[level]
  const surface = resize(img, limit)
  img.close()
  const jpg = await encode(surface, 'jpg', q)
  if (jpg.size >= bytes.length) return
  doc.context.assign(
    ref,
    doc.context.stream(new Uint8Array(await jpg.arrayBuffer()), {
      Type: 'XObject',
      Subtype: 'Image',
      Width: surface.width,
      Height: surface.height,
      Filter: 'DCTDecode',
      ColorSpace: profiledRGB ? dict.get(name('ColorSpace')) : 'DeviceRGB',
      BitsPerComponent: 8,
    }),
  )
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
    if (width) picture = await doc.embedJpg(await file.arrayBuffer())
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
