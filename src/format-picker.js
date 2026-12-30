import { formats, groups } from './formats.js'

const names = {
  jpg: 'JPEG image',
  png: 'Portable Network Graphics',
  webp: 'WebP image',
  pdf: 'PDF document',
  gif: 'GIF image',
  bmp: 'Bitmap',
  tiff: 'TIFF image',
  ico: 'Windows icon',
  cur: 'Windows cursor',
  heic: 'iPhone photo',
  heif: 'High Efficiency Image File',
  avif: 'AV1 image',
  svg: 'Scalable Vector Graphics',
  jxl: 'JPEG XL',
  jp2: 'JPEG 2000',
  psd: 'Adobe Photoshop',
  psb: 'Photoshop Large Document',
  dng: 'Digital Negative',
  cr2: 'Canon RAW',
  cr3: 'Canon RAW',
  nef: 'Nikon RAW',
  arw: 'Sony RAW',
  docx: 'Microsoft Word',
  xlsx: 'Microsoft Excel workbook',
  xls: 'Excel 97–2003',
  xlsb: 'Excel binary workbook',
  xlsm: 'Excel with macros',
  ods: 'OpenDocument spreadsheet',
  numbers: 'Apple Numbers spreadsheet',
  odt: 'OpenDocument text',
  rtf: 'Rich Text Format',
  epub: 'Electronic book',
  fb2: 'FictionBook',
  adoc: 'AsciiDoc',
  tex: 'LaTeX',
  ipynb: 'Jupyter notebook',
  py: 'Python source',
  js: 'JavaScript source',
  rs: 'Rust source',
  cpp: 'C++ source',
  bib: 'BibTeX references',
  yaml: 'YAML configuration',
  toml: 'TOML configuration',
  jsonl: 'JSON Lines',
  pptx: 'PowerPoint',
  md: 'Markdown',
  txt: 'Plain text',
  csv: 'Comma-separated values',
  tsv: 'Tab-separated values',
  json: 'JSON data',
  html: 'Web page',
  wav: 'Wave audio',
  mp3: 'MP3 audio',
  mp4: 'MPEG-4 video',
  mov: 'QuickTime video',
  mkv: 'Matroska video',
  webm: 'WebM video',
  m4a: 'MPEG-4 audio',
  srt: 'SubRip subtitles',
  vtt: 'WebVTT captions',
  ass: 'Advanced SubStation Alpha',
  flac: 'Free Lossless Audio Codec',
  aiff: 'Audio Interchange File Format',
  wma: 'Windows Media Audio',
  wmv: 'Windows Media Video',
  ogg: 'Ogg Vorbis audio',
  opus: 'Opus audio',
  avi: 'Audio Video Interleave',
  zip: 'ZIP archive',
  rar: 'RAR archive',
  'tar.gz': 'Gzip compressed tarball TGZ',
  'tar.bz2': 'Bzip2 compressed tarball TBZ2',
  'tar.xz': 'XZ compressed tarball TXZ',
  'tar.zst': 'Zstandard tarball',
  iso: 'ISO 9660 disc image',
  gz: 'Gzip',
  '7z': '7-Zip archive',
}
function match(ext, q) {
  return ext.includes(q) || names[ext]?.toLowerCase().includes(q)
}
function query(input) {
  return input.value.trim().toLowerCase().replace(/^\./, '')
}
function searchRoot(dialog, title, placeholder) {
  dialog.querySelector('h2').textContent = title
  const root = dialog.querySelector('#content')
  root.innerHTML =
    '<input type="search" autofocus autocomplete="off" spellcheck="false"><div id="formatResults" class="format-results"></div>'
  const input = root.querySelector('input')
  input.setAttribute('aria-label', placeholder)
  input.placeholder = placeholder
  input.setAttribute('aria-controls', 'formatResults')
  return { input, results: root.lastElementChild }
}
function alphabetic(list) {
  return [...list].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
}
function empty(results) {
  results.innerHTML = '<p class="no-formats">No matching formats. Try a different extension.</p>'
}
function grid(title, items, selected) {
  if (!items.length) return ''
  return `<h3>${title}</h3><div class="format-grid">${items.map((ext) => `<button type="button" data-format="${ext}" aria-pressed="${ext === selected}" title="${names[ext] || ext.toUpperCase()}">${ext.toUpperCase()}</button>`).join('')}</div>`
}

export function pickOutput(dialog, choices, selected, choose) {
  const { input, results } = searchRoot(dialog, 'Convert to', 'Search output formats')
  function list() {
    const q = query(input)
    const exact = choices.filter((x) => x === q)
    const other = alphabetic(choices.filter((x) => x !== q && match(x, q)))
    results.innerHTML = q
      ? grid('Matching formats', [...exact, ...other], selected)
      : grid('Popular', choices.slice(0, 8), selected) +
        grid('More formats', alphabetic(choices.slice(8)), selected)
    if (!results.childElementCount) empty(results)
    results.scrollTop = 0
  }
  results.onclick = (e) => {
    const target = e.target.closest('[data-format]')
    if (!target) return
    dialog.close()
    choose(target.dataset.format)
  }
  input.oninput = list
  input.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      results.querySelector('button')?.click()
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      results.querySelector('button')?.focus()
    }
  }
  list()
  dialog.showModal()
  input.focus()
}

export function catalog(dialog) {
  const { input, results } = searchRoot(dialog, 'Supported formats', 'Search formats, e.g. HEIC')
  const allInputs = new Set(groups.flatMap((g) => g.inputs))
  const allOutputs = new Set(groups.flatMap((g) => g.outputs))
  const root = results.parentNode
  const counts = document.createElement('p')
  counts.className = 'format-count'
  counts.textContent = allInputs.size + ' input extensions · ' + allOutputs.size + ' outputs'
  root.insertBefore(counts, results)
  function list() {
    const q = query(input)
    let content = ''
    if (allInputs.has(q)) {
      const { outputs, category } = formats('example.' + q)
      content += `<h3>From ${q.toUpperCase()} · ${category}</h3><p>To ${outputs.join(', ').toUpperCase()}</p>`
    }
    for (const group of groups) {
      const { category } = group
      const matches = (x) => !q || category.toLowerCase().includes(q) || match(x, q)
      const inputs = alphabetic(group.inputs.filter(matches))
      const outputs = alphabetic(group.outputs.filter(matches))
      if (!inputs.length && !outputs.length) continue
      const text = (label, items) =>
        items.length ? `<p><b>${label}</b> ${items.join(', ').toUpperCase()}</p>` : ''
      content += `<details ${q ? 'open' : ''}><summary>${category}<span>${inputs.length} in · ${outputs.length} out</span></summary>${text('From', inputs)}${text('To', outputs)}</details>`
    }
    results.innerHTML = content
    if (!content) empty(results)
    results.scrollTop = 0
  }
  input.oninput = list
  list()
}
