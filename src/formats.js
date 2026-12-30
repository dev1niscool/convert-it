import { imageInputs, imageOutputs, aliases } from './image-formats.js'
export const groups = [
  ['Images', imageInputs, imageOutputs],
  ['PDFs', 'pdf', 'jpg png webp txt docx'],
  ['Documents', 'txt md docx', 'pdf txt docx'],
  ['Data', 'csv tsv json', 'json csv tsv txt pdf'],
  ['Audio', 'mp3 wav m4a aac flac ogg oga opus aiff wma', 'mp3 wav flac ogg m4a opus aac'],
  [
    'Video',
    'mp4 mov webm mkv avi m4v mpg mpeg wmv flv 3gp',
    'mp4 webm mov mkv avi gif mp3 wav flac m4a ogg',
  ],
].map(([category, from, to]) => ({ category, inputs: from.split(' '), outputs: to.split(' ') }))

export const extension = (name) => (name.includes('.') ? name.split('.').pop().toLowerCase() : '')
export function formats(name) {
  const ext = extension(name)
  const group = groups.find((g) => g.inputs.includes(ext))
  if (!group) throw Error('Unsupported format. Check Supported formats for your options.')
  return {
    category: group.category,
    ext,
    outputs: group.outputs.filter(
      (x) =>
        x !== (group.category === 'Images' && Object.hasOwn(aliases, ext) ? aliases[ext] : ext),
    ),
  }
}
export function size(n) {
  const i = n >= 1e9 ? 3 : n >= 1e6 ? 2 : n >= 1e3 ? 1 : 0
  return +(n / 1000 ** i).toFixed(i ? 2 : 0) + ' ' + ['B', 'KB', 'MB', 'GB'][i]
}
export function uniqueName(name, used) {
  const dot = name.lastIndexOf('.')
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
  let rows
  if (ext === 'json') {
    const items = JSON.parse(text)
    if (!Array.isArray(items) || !items.length || items.some((x) => !x || typeof x !== 'object'))
      throw Error('Use a JSON array of objects or rows.')
    if (items.every(Array.isArray)) rows = items
    else {
      const keys = [...new Set(items.flatMap(Object.keys))]
      if (keys.length * items.length > 2000000) throw Error('This table has too many cells.')
      rows = [keys, ...items.map((x) => keys.map((k) => (Object.hasOwn(x, k) ? x[k] : '')))]
    }
  } else rows = parseRows(text, ext === 'tsv' ? '\t' : ',')
  if (to === 'json') {
    const [keys, ...items] = rows
    if (
      !keys ||
      keys.some((x) => !x) ||
      new Set(keys).size !== keys.length ||
      items.some((x) => x.length !== keys.length)
    )
      throw Error('Use unique column headings and the same number of fields in each row.')
    return JSON.stringify(
      items.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i]]))),
      null,
      2,
    )
  }
  const sep = to === 'csv' ? ',' : '\t'
  return rows
    .map((r) =>
      r
        .map((x) => {
          let s = x && typeof x === 'object' ? JSON.stringify(x) : String(x ?? '')
          if (/^[\s]*[=+@-]/.test(s) && !/^-\d+(\.\d+)?$/.test(s)) s = "'" + s
          return /["\n\r]/.test(s) || s.includes(sep) ? '"' + s.replaceAll('"', '""') + '"' : s
        })
        .join(sep),
    )
    .join('\r\n')
}
