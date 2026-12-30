import { dataGroups } from './data-formats.js'
import { rowsFromItems, records, delimited } from './tables.js'
import { archiveGroups, archives, wrapping, originalExtension } from './archive-formats.js'
import { documentGroups } from './document-formats.js'
import {
  audioInputs,
  audioOutputs,
  videoInputs,
  videoOutputs,
  subInputs,
  subOutputs,
} from './media-formats.js'
import { imageInputs, imageOutputs, aliases, pdfImages, photoOutputs } from './image-formats.js'
export const groups = [
  ['Images', imageInputs, imageOutputs],
  ['PDFs', 'pdf', [...pdfImages.slice(0, 3), 'txt', 'docx', ...pdfImages.slice(3)].join(' ')],
  ...documentGroups,
  ...archiveGroups,
  [
    '3D models',
    'obj stl ply glb gltf fbx 3ds md2 vox off',
    'glb obj stl ply gltf usdz 3mf off xyz wrl amf dae',
  ],
  ['Fonts', 'ttf otf woff woff2 ttc otc', 'woff2 woff ttf otf svg'],
  ...dataGroups,
  ['Audio', audioInputs, audioOutputs],
  ['Video', videoInputs, [videoOutputs, ...photoOutputs].join(' ')],
  ['Subtitles', subInputs, subOutputs],
  // libopenmpt_get_supported_extensions, with PPM reserved for images.
  [
    'Tracker modules',
    'mptm mod s3m xm it 667 669 amf ams c67 cba dbm digi dmf dsm dsym dtm etx far fc fc13 fc14 fmt fst ftm imf ims ice j2b m15 mdl med mms mt2 mtm mus nst okt plm psm pt36 ptm puma rtm sfx sfx2 smod st26 stk stm stx stp symmod tcb gmc gtk gt2 ult unic wow xmf gdm mo3 oxm umx xpk mmcmp',
    audioOutputs.replace('mp3 wav', 'wav mp3'),
  ],
].map(([category, from, to]) => ({ category, inputs: from.split(' '), outputs: to.split(' ') }))

export function extension(name) {
  const parts = name.toLowerCase().split('.')
  if (parts.length < 2) return ''
  const compound = parts.slice(-2).join('.')
  return parts.length > 2 && Object.hasOwn(archives, compound) ? compound : parts.at(-1)
}
export function formats(name) {
  const ext = extension(name)
  const group = groups.find((g) => g.inputs.includes(ext))
  if (!group) throw Error('Unsupported format. Check Supported formats for your options.')
  const extra = ['apng', 'gif'].includes(ext) ? ['mp4', 'webm', 'mov', 'mkv', 'avi'] : []
  const restored = originalExtension(name)
  if (!['Archives', 'Comic archives', 'Compressed files', 'Binary data'].includes(group.category))
    extra.push(...wrapping)
  const choices = new Set([...(restored ? [restored] : []), ...group.outputs, ...extra])
  return {
    category: group.category,
    ext,
    outputs: [...choices].filter((x) => {
      if (x === ext || (ext === 'otf' && x === 'ttf')) return false
      if (group.category !== 'Images') return true
      const canonical = aliases[ext] || ext
      if (['jpeg', 'tif'].includes(x)) return aliases[x] !== canonical
      return x !== canonical
    }),
  }
}
export function size(n) {
  const i = n >= 1e9 ? 3 : n >= 1e6 ? 2 : n >= 1e3 ? 1 : 0
  return +(n / 1000 ** i).toFixed(i ? 2 : 0) + ' ' + ['B', 'KB', 'MB', 'GB'][i]
}
export function uniqueName(name, used) {
  const suffix = extension(name)
  const dot = suffix ? name.length - suffix.length - 1 : name.length
  let candidate = name
  for (let i = 2; used.has(candidate.toLowerCase()); i++)
    candidate = name.slice(0, dot) + ' (' + i + ')' + name.slice(dot)
  used.add(candidate.toLowerCase())
  return candidate
}
export function parseRows(text, sep) {
  let rows = [],
    row = [],
    quoted = false,
    field = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"' && quoted && text[i + 1] === '"') {
      field += '"'
      i++
    } else if (c === '"' && (quoted || !field)) quoted = !quoted
    else if (!quoted && c === sep) {
      row.push(field)
      field = ''
    } else if (!quoted && (c === '\n' || c === '\r')) {
      rows.push([...row, field])
      field = ''
      row = []
      if (c === '\r' && text[i + 1] === '\n') i++
    } else field += c
  }
  if (quoted) throw Error('An opening quote is missing its closing quote.')
  if (field || row.length) rows.push([...row, field])
  return rows
}
export function dataConvert(text, ext, to) {
  if (to === 'txt' || to === 'pdf') return text
  const rows =
    ext === 'json' ? rowsFromItems(JSON.parse(text)) : parseRows(text, ext === 'tsv' ? '\t' : ',')
  if (to === 'json') return JSON.stringify(records(rows), null, 2)
  return delimited(rows, to === 'csv' ? ',' : '\t')
}
