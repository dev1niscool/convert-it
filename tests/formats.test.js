import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formats, groups, uniqueName, dataConvert, parseRows, size } from '../src/formats.js'

test('all inputs have at least one distinct output', () => {
  for (const g of groups)
    for (const ext of g.inputs) {
      const file = formats('a.report.' + ext.toUpperCase())
      assert.ok(file.outputs.length)
      assert.ok(!file.outputs.includes(ext))
      assert.equal(file.category, g.category)
    }
  assert.throws(() => formats('unlabelled'))
  assert.throws(() => formats('fake.pdf.exe'))
})
test('duplicate downloads are named safely even on case-insensitive filesystems', () => {
  const used = new Set()
  assert.equal(uniqueName('x.png', used), 'x.png')
  assert.equal(uniqueName('X.PNG', used), 'X (2).PNG')
  assert.equal(uniqueName('x.png', used), 'x (3).png')
})
test('file sizes use decimal units like Finder', () => {
  assert.equal(size(1000), '1 KB')
  assert.equal(size(1024), '1.02 KB')
  assert.equal(size(1e9), '1 GB')
  assert.equal(size(36800000), '36.8 MB')
  assert.equal(size(0), '0 B')
})
test('CSV handles quoted commas, line breaks, escaped quotes and trailing empty cells', () => {
  assert.deepEqual(parseRows('a,"b,c","d""e"\r\n"q\nr",s,', ','), [
    ['a', 'b,c', 'd"e'],
    ['q\nr', 's', ''],
  ])
  assert.throws(() => parseRows('"unclosed', ','))
})
test('data conversion preserves keys and rejects ambiguous columns', () => {
  assert.deepEqual(JSON.parse(dataConvert('col1,col2\n12,hello', 'csv', 'json')), [
    { col1: '12', col2: 'hello' },
  ])
  assert.throws(() => dataConvert('a,a\n1,2', 'csv', 'json'))
  assert.throws(() => dataConvert('a,b\n1', 'csv', 'json'))
  assert.equal(dataConvert('[{"a":"=1","b":-3}]', 'json', 'csv'), "a,b\r\n'=1,-3")
})
