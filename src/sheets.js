import { read, write, utils, set_cptable } from './vendor/sheet/xlsx.mjs'
import * as codepages from './vendor/sheet/cpexcel.full.mjs'
import { cell, checkTable } from './tables.js'
import { checkContainer } from './containers.js'
set_cptable(codepages)

export async function readSheet(file) {
  if ((await file.slice(0, 2).text()) === 'PK') await checkContainer(file)
  let book
  try {
    book = read(await file.arrayBuffer(), {
      type: 'array',
      cellFormula: false,
      cellHTML: false,
      bookVBA: false,
      cellDates: true,
      sheets: 0,
    })
  } catch {
    throw Error('Use a valid, unencrypted spreadsheet.')
  }
  const first = book.Sheets[book.SheetNames[0]]
  if (!first?.['!ref']) throw Error('The first sheet is empty.')
  const { s, e } = utils.decode_range(first['!ref'])
  checkTable(e.r - s.r + 1, e.c - s.c + 1)
  return utils
    .sheet_to_json(first, { header: 1, raw: true, defval: '' })
    .map((row) => row.map((value) => (value instanceof Date ? value.toISOString() : value)))
}
export async function writeSheet(rows, to) {
  const width = rows.reduce((n, row) => Math.max(n, row.length), 0)
  checkTable(rows.length, width)
  if (
    (to === 'xls' && (width > 256 || rows.length > 65536)) ||
    (to === 'numbers' && (width > 1000 || rows.length > 1000000)) ||
    (['wk1', 'wk3'].includes(to) && (width > 256 || rows.length > 8192))
  )
    throw Error('This table is too large for the requested format. Try XLSX.')
  // Copy values into a fresh workbook. Do not carry formulas, hyperlinks,
  // embedded macros, or arbitrary worksheet objects into a new download.
  const data = rows.map((row) =>
    row.map((value) => {
      const v = cell(value)
      if (typeof v === 'string' && v.length > 32767) throw Error('One of the cells is too long.')
      return v
    }),
  )
  const book = utils.book_new()
  utils.book_append_sheet(book, utils.aoa_to_sheet(data), 'Sheet1')
  const opts = { bookType: to, type: 'array', compression: true }
  if (to === 'numbers') opts.numbers = (await import('./vendor/sheet/numbers.mjs')).default
  try {
    return new Blob([write(book, opts)], { type: 'application/octet-stream' })
  } catch {
    throw Error('This table cannot be written in the selected format. Try XLSX or CSV.')
  }
}
