export const books = 'xlsx ods xls xlsb numbers fods xlml dbf slk dif wk1 wk3 prn eth'
export const structured = 'json yaml yml toml ini json5 jsonc jsonl ndjson'
const sheets = books + ' xltx xltm xlsm xlt ots sylk wk2 wk4 wks 123 wq1 wq2 qpw'
export const dataGroups = [
  [
    'Data',
    'csv tsv ' + structured,
    'json csv tsv xlsx yaml txt pdf jsonl ' +
      books.split(' ').slice(1).join(' ') +
      ' json5 jsonc toml ini yml ndjson html rtf xml',
  ],
  [
    'Spreadsheets',
    sheets,
    'csv xlsx ods json tsv pdf numbers xls ' +
      books
        .split(' ')
        .slice(3)
        .filter((x) => x !== 'numbers')
        .join(' ') +
      ' txt html rtf xml yaml jsonl',
  ],
]
