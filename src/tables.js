// Tabular conversion is shared by the spreadsheet and structured-data workers.
export function checkTable(height, width) {
  if (
    !Number.isSafeInteger(height) ||
    !Number.isSafeInteger(width) ||
    height < 1 ||
    width < 1 ||
    height > 200000 ||
    width > 16384 ||
    width * height > 2000000
  )
    throw Error(
      'Use a nonempty table with up to 200,000 rows, 16,384 columns and two million cells.',
    )
}
export function rowsFromItems(value) {
  const items = Array.isArray(value) ? value : [value]
  if (!items.length || items.some((x) => !x || typeof x !== 'object'))
    throw Error('Use a list of objects or rows for table output.')
  if (items.every(Array.isArray)) return items
  if (items.some(Array.isArray)) throw Error('Use only objects or only arrays for table rows.')
  const keys = [...new Set(items.flatMap(Object.keys))]
  checkTable(items.length + 1, keys.length)
  return [keys, ...items.map((x) => keys.map((k) => (Object.hasOwn(x, k) ? x[k] : '')))]
}
export function records(rows) {
  const [header, ...items] = rows
  const keys = header?.map((x) => String(x ?? ''))
  if (
    !keys ||
    keys.some((x) => !x) ||
    new Set(keys).size !== keys.length ||
    items.some((x) => x.length !== keys.length)
  )
    throw Error('Use unique column headings and the same number of fields in each row.')
  return items.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i]])))
}
export function cell(value) {
  if (value && typeof value === 'object') return JSON.stringify(value)
  return value ?? ''
}
export function delimited(rows, sep) {
  return rows
    .map((r) =>
      r
        .map((x) => {
          let s = String(cell(x))
          if (/^\s*[=+@-]/.test(s) && !/^-\d+(\.\d+)?$/.test(s)) s = "'" + s
          return /["\n\r]/.test(s) || s.includes(sep) ? '"' + s.replaceAll('"', '""') + '"' : s
        })
        .join(sep),
    )
    .join('\r\n')
}
