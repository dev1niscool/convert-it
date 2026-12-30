import { dataConvert, parseRows } from './formats.js'
import { records, rowsFromItems, delimited, cell, checkTable } from './tables.js'
import { structured } from './data-formats.js'

const lines = ['jsonl', 'ndjson']
const plain = (text) => new Blob([text], { type: 'text/plain;charset=utf-8' })
const profile = {
  json5: 'JSON5',
  jsonc: 'JSONC',
  yaml: 'YAML',
  yml: 'YAML',
  ini: 'INI',
  toml: 'TOML',
}

// Bound traversal before expanding YAML aliases or serializing deeply nested objects.
function validate(data) {
  const seen = new WeakSet()
  let count = 0
  function visit(value, depth) {
    if (++count > 2000000 || depth > 100) throw Error('The data is too large or nested too deeply.')
    if (typeof value === 'number' && !Number.isFinite(value)) throw Error('Use finite numbers.')
    if (!value || typeof value !== 'object') return
    if (seen.has(value)) throw Error('Repeated references are unsupported. Expand aliases first.')
    seen.add(value)
    for (const [key, item] of Object.entries(value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key))
        throw Error('Unsupported configuration key.')
      visit(item, depth + 1)
    }
  }
  visit(data, 0)
}
const escape = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

// Render only plain cell values. A link, formula or snippet of HTML in
// a spreadsheet must stay inert when the downloaded table is opened.
function htmlTable(rows) {
  checkTable(
    rows.length,
    rows.reduce((width, row) => Math.max(width, row.length), 0),
  )
  const header =
    '<!doctype html><html><head><meta charset="utf-8">' +
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; base-uri 'none'; form-action 'none'\">" +
    '<title>Table</title></head><body><table border="1">'
  const body = rows
    .map(
      (row) =>
        '<tr>' + row.map((value) => '<td>' + escape(cell(value)) + '</td>').join('') + '</tr>',
    )
    .join('\n')
  return new Blob([header, body, '</table></body></html>'], { type: 'text/html;charset=utf-8' })
}

function xml(value) {
  if (value === null) return '<null/>'
  if (Array.isArray(value))
    return '<array>' + value.map((x) => '<item>' + xml(x) + '</item>').join('') + '</array>'
  if (typeof value === 'object')
    return (
      '<object>' +
      Object.entries(value)
        .map(([key, item]) => '<field name="' + escape(key) + '">' + xml(item) + '</field>')
        .join('') +
      '</object>'
    )
  return '<' + typeof value + '>' + escape(value) + '</' + typeof value + '>'
}

async function parse(text, ext) {
  if (ext === 'json') return JSON.parse(text)
  if (lines.includes(ext))
    return text
      .split(/\r?\n/)
      .filter((s) => s.trim())
      .map((s) => JSON.parse(s))
  const lib = await import('./vendor/confbox/index.mjs')
  try {
    return lib['parse' + profile[ext]](text)
  } catch {
    throw Error('Could not parse this ' + ext.toUpperCase() + ' file. Check its syntax.')
  }
}
async function serialize(value, to) {
  validate(value)
  if (to === 'json') return JSON.stringify(value, null, 2)
  if (to === 'xml') return '<?xml version="1.0" encoding="UTF-8"?>\n' + xml(value)
  if (lines.includes(to))
    return (Array.isArray(value) ? value : [value]).map((v) => JSON.stringify(v)).join('\n') + '\n'
  if (to === 'ini' && Array.isArray(value)) {
    if (!value.every((v) => v && typeof v === 'object' && !Array.isArray(v)))
      throw Error('INI export requires a configuration object or a list of records.')
    value = Object.fromEntries(value.map((v, i) => ['row' + (i + 1), v]))
  }
  if (to === 'toml' && Array.isArray(value)) value = { rows: value }
  const lib = await import('./vendor/confbox/index.mjs')
  try {
    return lib['stringify' + profile[to]](value)
  } catch {
    throw Error('These values cannot be represented in ' + to.toUpperCase() + '. Try JSON.')
  }
}

export async function convertData({ file, ext, to, spreadsheet }) {
  let rows, data
  if (spreadsheet) {
    const { readSheet } = await import('./sheets.js')
    rows = await readSheet(file)
  } else {
    const text = await file.text()
    if (to === 'txt') return plain(text)
    if (['json', 'tsv', 'csv'].includes(ext) && ['json', 'csv', 'tsv'].includes(to))
      return plain(dataConvert(text, ext, to))
    if (['csv', 'tsv'].includes(ext)) rows = parseRows(text, ext === 'csv' ? ',' : '\t')
    else {
      data = await parse(text, ext)
      if (data === undefined) throw Error('This file contains no data.')
      validate(data)
    }
  }
  if (structured.split(' ').includes(to) || to === 'xml')
    return plain(await serialize(rows ? records(rows) : data, to))
  rows ??= rowsFromItems(data)
  if (to === 'html') return htmlTable(rows)
  if (['csv', 'tsv', 'txt'].includes(to)) return plain(delimited(rows, to === 'csv' ? ',' : '\t'))
  const { writeSheet } = await import('./sheets.js')
  return writeSheet(rows, to)
}
