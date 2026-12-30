import { compression, encoded } from './archive-formats.js'
import { rawPCM, stillOutputs } from './media-formats.js'
import { pickOutput, catalog } from './format-picker.js'
import { pdfImages, photoOutputs, sampleOutputs } from './image-formats.js'
import { decorate, icon } from './icons.js'
import { groups, formats, size, extension } from './formats.js'
import { processFile, merge, bundle, preview } from './convert.js'

const $ = (s) => document.querySelector(s)
const tools = {
  convert: [
    'File Converter',
    'Convert HEIC photos, videos, documents and more in your browser.',
    'Convert',
  ],
  compress: [
    'Compress PDF',
    'Make your PDFs smaller with three levels of compression.',
    'Compress PDF',
  ],
  merge: ['Merge PDF', 'Combine multiple PDFs into one document, in any order.', 'Merge PDF'],
}
const settings = [
  ['minimal', 'Minimal', 'Highest quality'],
  ['standard', 'Standard', 'Balanced quality'],
  ['extreme', 'Extreme', 'Smallest size'],
]
const pick = $('#files'),
  workspace = $('#workspace'),
  notice = $('#notice')
const queues = { convert: [], compress: [], merge: [] }
let mode = 'convert',
  level = 'standard',
  active = null,
  merged = null,
  dragIndex = null
const queue = () => queues[mode]
const escape = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const button = (action, symbol, label, cls = 'small', show = false, disabled = false) =>
  `<button data-action="${action}" class="${cls}" aria-label="${label}" title="${label}" ${disabled ? 'disabled' : ''}>${symbol ? icon(symbol) : ''}${show ? label : ''}</button>`
function switchTo(next) {
  if (active) return
  mode = next
  for (const b of document.querySelectorAll('[data-tool]'))
    b.setAttribute('aria-pressed', b.dataset.tool === mode)
  $('#title').textContent = tools[mode][0]
  document.title = 'Convert It — ' + tools[mode][0]
  $('#description').textContent = tools[mode][1]
  $('#prompt').textContent = mode === 'convert' ? 'Drop your files here' : 'Drop your PDFs here'
  $('#choose span').textContent = mode === 'convert' ? 'Choose files' : 'Choose PDFs'
  pick.accept =
    mode === 'convert'
      ? [
          'image/heic',
          'image/heif',
          'image/heic-sequence',
          'image/heif-sequence',
          ...groups.flatMap((g) => g.inputs.map((ext) => '.' + ext)),
        ].join(',')
      : '.pdf,application/pdf'
  notice.textContent = ''
  render()
}
function clearResult(item) {
  if (item.result) URL.revokeObjectURL(item.result.url)
  item.result = null
  item.error = ''
}
function resetMerge() {
  if (mode === 'merge' && merged) {
    URL.revokeObjectURL(merged.url)
    merged = null
  }
}
function dispose(item) {
  clearResult(item)
  item.controller?.abort()
  if (item.preview) URL.revokeObjectURL(item.preview)
}
async function inspect(item) {
  try {
    const { image, count } = await preview(item.file, item.controller.signal)
    if (item.controller.signal.aborted) return
    item.preview = URL.createObjectURL(image)
    item.count = count
    if (mode === 'merge' && !active) {
      const row = workspace.querySelectorAll('.row')[queue().indexOf(item)]
      if (row) {
        row.querySelector('.file-icon').innerHTML = thumbnail(item)
        row.querySelector('.meta').textContent = meta(item)
      }
    }
  } catch (error) {
    if (error.lockedIndex === 0 && !item.controller.signal.aborted) {
      item.locked = true
      const row = workspace.querySelectorAll('.row')[queue().indexOf(item)]
      if (mode === 'merge' && row) row.querySelector('.file-icon').innerHTML = thumbnail(item)
    }
  }
}
let previewChain = Promise.resolve()
function add(files) {
  if (active) return
  const errors = []
  let added = 0
  for (const file of files) {
    try {
      if (mode !== 'convert' && extension(file.name) !== 'pdf') throw Error('Choose PDFs only.')
      const info = formats(file.name)
      if (queue().length >= 100) throw Error('Process up to 100 files at a time.')
      if (!file.size) throw Error('The file is empty.')
      if (
        mode === 'merge' &&
        queue().reduce((n, item) => n + item.file.size, file.size) > 350 * 1024 ** 2
      )
        throw Error('Merge up to 350 MiB at a time.')
      const limit = [
        'Data',
        'Spreadsheets',
        'Fonts',
        '3D models',
        'Documents',
        'Bibliographies',
        'Source code',
        'Tracker modules',
        'Subtitles',
      ].includes(info.category)
        ? 16
        : ['Archives', 'Comic archives', 'Compressed files'].includes(info.category) ||
            ['icns', 'kra', 'ora'].includes(info.ext)
          ? 96
          : 250
      if (file.size > limit * 1024 ** 2)
        throw Error('The file exceeds the ' + limit + ' MiB limit.')
      const item = { file, ...info, to: info.outputs[0] }
      queue().push(item)
      added++
      if (mode === 'merge') {
        item.controller = new AbortController()
        previewChain = previewChain.then(() => {
          if (!item.controller.signal.aborted) return inspect(item)
        })
      }
    } catch (e) {
      errors.push(file.name + ' — ' + e.message)
    }
  }
  if (added) resetMerge()
  notice.textContent = errors.slice(0, 3).join(' · ')
  pick.value = ''
  render()
}
function thumbnail(item) {
  if (item.locked)
    return (
      '<span title="Password required when merging" role="img" aria-label="Password protected">' +
      icon('lock') +
      '</span>'
    )
  return item.preview ? `<img src="${item.preview}" alt="">` : icon('file')
}
function meta(item) {
  return (
    item.ext.toUpperCase() +
    ' · ' +
    size(item.file.size) +
    (item.count ? ' · ' + item.count + ' page' + (item.count === 1 ? '' : 's') : '')
  )
}
function commonOutputs(items) {
  return items[0].outputs.filter((o) => items.every((x) => x.outputs.includes(o)))
}
function selector(options, value, label) {
  if (options.length > 12) {
    const caption = value.toUpperCase() || 'Mixed'
    return `<button class="format-button" data-action="format" aria-haspopup="dialog" aria-label="${escape(label)}, ${caption}">${caption}${icon('down')}</button>`
  }
  return `<select aria-label="${escape(label)}">${options.map((x) => `<option value="${x}" ${x === value ? 'selected' : ''}>${x.toUpperCase() || 'Mixed'}</option>`).join('')}</select>`
}
function link(result, label = 'Download', cls = 'download') {
  return `<a class="${cls}" href="${result.url}" download="${escape(result.name)}">${icon('download')}${label}</a>`
}
function fileResult(result) {
  if (!result) return ''
  if (result.unchanged) return `<div class="meta">${escape(result.note)}</div>`
  return `<div class="success">${escape(result.name)} · ${size(result.blob.size)} ${escape(result.note || '')}</div>
          ${result.warning ? `<span class="error">${escape(result.warning)}</span>` : ''}`
}
function row(item, i) {
  const sorting = mode === 'merge'
  const { result, error } = item
  return `<div class="row" data-index="${i}" draggable="${sorting && !active}">
    ${sorting ? `<span class="grip">${icon('grip')}</span><b>${i + 1}</b>` : ''}
    <div class="file-icon">${thumbnail(item)}</div>
    <div class="details"><strong title="${escape(item.file.name)}">${escape(item.file.name)}</strong><div class="meta">${meta(item)}</div>
    ${error ? `<span class="error">${escape(error)}</span>` : ''}
    ${fileResult(result)}</div>
    ${mode === 'convert' && !active ? `<div class="output">${icon('arrow')}${selector(item.outputs, item.to, 'Output for ' + item.file.name)}</div>` : ''}
    ${sorting && !active ? button('up', 'up', 'Move up', 'small', false, i === 0) + button('down', 'down', 'Move down', 'small', false, i === queue().length - 1) : ''}
    ${result ? link(result) : ''}
    ${active ? '' : button('remove', 'x', 'Remove file')}
  </div>`
}
function hints() {
  const tips = new Set()
  for (const { category, ext, to } of queue()) {
    if (Object.hasOwn(compression, to)) {
      tips.add(
        'This wraps the original file in a compressed stream. Already compressed files may not shrink.',
      )
      continue
    }
    if (encoded.includes(to) || encoded.includes(ext)) {
      tips.add('Base64 and hexadecimal convert raw bytes to or from text. Use files up to 32 MiB.')
      continue
    }
    if (to === 'm4r') tips.add('Ringtones include up to the first 30 seconds.')

    if ((category === 'Documents' && to === 'pdf') || (ext === 'pdf' && to === 'docx'))
      tips.add('This conversion uses plain text. Layout and embedded images are omitted.')
    else if (category === 'Documents' && to !== 'txt' && ext !== 'txt')
      tips.add('Document layout may change. Some images and interactive elements may be omitted.')
    if (category === '3D models')
      tips.add(
        'Use a self-contained model. Exports keep static geometry. Textures, animation and material settings are omitted.',
      )
    if (category === 'Fonts') {
      if (to === 'svg')
        tips.add('SVG creates a preview of letters and numbers outlined in this font.')
      if (to === 'otf')
        tips.add('Converting outlines to OpenType may change kerning, hints or variations.')
      if (['ttc', 'otc'].includes(ext))
        tips.add('Only the first font in the collection is converted.')
    }
    if (category === 'Spreadsheets')
      tips.add(
        'Only values from the first worksheet are converted. Formatting, formulas and macros are omitted.',
      )
    if (
      category === 'Data' &&
      !['csv', 'tsv'].includes(ext) &&
      ['csv', 'tsv', 'xlsx', 'ods', 'xls'].includes(to)
    )
      tips.add('For table output, use an object, a list of records or a list of rows.')
    if (['Archives', 'Comic archives', 'Compressed files'].includes(category))
      tips.add(
        'Up to 5,000 files and 128 MiB expanded. Encrypted entries and links are unsupported. File permissions are reset.',
      )
    if (category === 'Source code')
      tips.add('Source files are exported as readable text or code listings. Code is never run.')
    if (ext === 'pdf' && pdfImages.includes(to))
      tips.add('Multiple pages download as a ZIP of images.')
    if (['kra', 'ora'].includes(ext))
      tips.add('This uses the merged image stored in the project. Layers are omitted.')
    if (ext === 'icns') tips.add('This uses the largest PNG or JPEG 2000 image in the icon.')
    if (to === 'icns')
      tips.add('The image is centered on transparent squares from 16 to 1,024 pixels.')
    if (photoOutputs.includes(to))
      tips.add(
        'HEIC and HEIF use 8-bit HEVC. Transparent areas become white. Large photos may take a moment.',
      )
    if (category === 'Images' && ['svg', 'svgz'].includes(to))
      tips.add('SVG output embeds the image as a bitmap.')
    if (category === 'Images' && sampleOutputs.split(' ').includes(to))
      tips.add(
        'Raw pixels have no header. Keep the original width and height for opening the output.',
      )
    if (
      ['gif', 'ico', 'heics', 'heifs', 'apng', 'tiff', 'tif', 'mng'].includes(ext) &&
      !['mp4', 'webm', 'mov', 'mkv', 'avi'].includes(to)
    )
      tips.add('Only the first image is converted.')
    if (category === 'Tracker modules')
      tips.add('Tracker modules render to stereo audio, up to 10 minutes per file.')
    if (category === 'Video' && (stillOutputs.includes(to) || photoOutputs.includes(to)))
      tips.add('This saves the first video frame as an image.')
    if (rawPCM.split(' ').includes(ext) || rawPCM.split(' ').includes(to) || ext === 'pcm')
      tips.add('Raw PCM uses one channel at 44.1 kHz. PCM files use 16-bit little-endian samples.')
    if (
      ['Video', 'Audio', 'Subtitles'].includes(category) ||
      ['mp4', 'webm', 'mov', 'mkv', 'avi'].includes(to)
    )
      tips.add('The media engine downloads on first use. Large files can take several minutes.')
  }
  return [...tips].join(' ')
}
function render() {
  const items = queue(),
    count = items.length
  $('#drop').hidden = !!count
  workspace.hidden = !count
  for (const b of document.querySelectorAll('[data-tool]')) b.disabled = !!active
  if (!count) {
    workspace.replaceChildren()
    return
  }
  const mergeResult = mode === 'merge' ? merged : null
  const done = items.filter((x) => x.result).length
  const common = mode === 'convert' && count > 1 ? commonOutputs(items) : []
  const all = common.length
    ? `<label class="all">Convert all to ${selector(['', ...common], items.every((x) => x.to === items[0].to) ? items[0].to : '', 'Output for all files')}</label>`
    : ''
  const hint =
    mode === 'merge'
      ? count < 2
        ? 'Add at least two PDFs to merge.'
        : 'Drag files or use the arrows to change the page order.'
      : mode === 'convert'
        ? hints()
        : level === 'extreme'
          ? ''
          : 'Shrinks embedded images while keeping text selectable.'
  workspace.innerHTML = `<div class="queue-head"><h2>${count} file${count === 1 ? '' : 's'}</h2>
    ${active ? '' : all + button('add', 'plus', 'Add files', 'add', true)}</div>
    <div class="rows">${items.map(row).join('')}</div>
    ${
      mode === 'compress'
        ? '<fieldset ' +
          (active ? 'disabled' : '') +
          '><legend>Compression level</legend>' +
          settings
            .map(
              ([key, title, detail]) =>
                `<label><input type="radio" name="level" value="${key}" ${key === level ? 'checked' : ''}><span>${title}<small>${detail}</small></span></label>`,
            )
            .join('') +
          '</fieldset>'
        : ''
    }
    ${hint ? `<p class="hint">${hint}</p>` : ''}
    ${mergeResult ? `<p class="success">Merged ${count} files · ${size(mergeResult.blob.size)}${mergeResult.protected ? ' · Password protected' : ''}</p>` : ''}
    <div class="controls">
    ${
      active
        ? `<div class="progress"><span id="step">Preparing files…</span><progress max="1" value="0"></progress></div>${button('cancel', '', 'Cancel', 'secondary', true)}`
        : button(
            'clear',
            '',
            done === count || mergeResult ? 'Start over' : 'Clear all',
            'secondary',
            true,
          ) +
          (mergeResult
            ? link(mergeResult, 'Download PDF', 'primary')
            : done === count
              ? count > 1
                ? button('zip', 'download', 'Download all (ZIP)', 'primary', true)
                : ''
              : button(
                  'run',
                  'arrow',
                  tools[mode][2],
                  'primary run',
                  true,
                  mode === 'merge' && count < 2,
                ))
    }
    </div>`
}
function move(from, to) {
  if (from === to || to < 0 || to >= queue().length) return
  const [item] = queue().splice(from, 1)
  queue().splice(to, 0, item)
  resetMerge()
  render()
  $('#status').textContent = item.file.name + ' moved to position ' + (to + 1)
}
function prepared(data) {
  // The link is a download, even when the browser can preview this MIME
  // type. Keep the original Blob for ZIP export.
  const download = data.blob.slice(0, data.blob.size, 'application/octet-stream')
  return { ...data, url: URL.createObjectURL(download) }
}
function friendly(error) {
  const msg = error.message || ''
  if (error.name === 'SyntaxError') return 'Invalid file contents. Check the format and try again.'
  if (/decode|bitmap/i.test(msg))
    return 'Could not read this image. Check its format and browser support.'
  return msg.slice(0, 170) || 'Could not process this file.'
}
function askPassword(name, retry = false, creating = false) {
  const modal = $('#passwordDialog')
  const first = $('#pdfPassword'),
    second = $('#confirmPassword'),
    error = $('#passwordError')
  $('#passwordTitle').textContent = creating ? 'Protect merged PDF' : 'Open protected PDF'
  $('#protectedName').textContent = name
  $('#passwordLabel').textContent = creating ? 'New password' : 'PDF password'
  $('#repeatPassword').hidden = !creating
  first.autocomplete = creating ? 'new-password' : 'off'
  $('#passwordHint').textContent = creating
    ? 'Set a password for the merged file. You’ll need it to open the download.'
    : {
        compress: 'The compressed PDF keeps its original password.',
        merge: 'After merging, you’ll choose a new password for the combined PDF.',
        convert: 'The converted download won’t be password protected.',
      }[mode] + ' Your password stays in this tab.'
  error.textContent = retry ? 'Incorrect password. Please try again.' : ''
  $('#submitPassword').textContent = creating ? 'Protect PDF' : 'Open PDF'
  return new Promise((resolve, reject) => {
    function finish(value) {
      first.value = second.value = ''
      first.onkeydown = second.onkeydown = modal.oncancel = null
      $('#dismissPassword').onclick =
        $('#cancelPassword').onclick =
        $('#passwordForm').onsubmit =
          null
      modal.close()
      if (value === undefined) reject(Error('Password entry cancelled.'))
      else resolve(value)
    }
    function submit() {
      if (!first.value || first.value.includes('\0')) {
        error.textContent = 'Enter a password to continue.'
        first.focus()
      } else if (creating && new TextEncoder().encode(first.value).length > 127) {
        error.textContent = 'Choose a shorter password (up to 127 UTF-8 bytes).'
      } else if (creating && second.value !== first.value) {
        error.textContent = 'The passwords don’t match.'
        second.focus()
      } else finish(first.value)
    }
    modal.oncancel = (e) => {
      e.preventDefault()
      finish()
    }
    $('#dismissPassword').onclick = $('#cancelPassword').onclick = () => finish()
    $('#passwordForm').onsubmit = (e) => {
      e.preventDefault()
      submit()
    }
    first.onkeydown = second.onkeydown = (e) => {
      if (e.key !== 'Enter' || e.isComposing) return
      e.preventDefault()
      if (e.target === first && creating) second.focus()
      else submit()
    }
    modal.showModal()
    first.focus()
  })
}
async function run(zip) {
  const items = queue()
  const controller = new AbortController(),
    signal = controller.signal
  active = controller
  notice.textContent = ''
  render()
  const step = (text, p) => {
    $('#step').textContent = text
    $('progress').value = p
  }
  try {
    if (zip) {
      step('Building ZIP…', 0.5)
      const result = prepared({
        name: 'converted.zip',
        blob: await bundle(items.map((x) => x.result)),
      })
      if (!signal.aborted) {
        const a = document.createElement('a')
        a.href = result.url
        a.download = result.name
        a.click()
      }
      setTimeout(() => URL.revokeObjectURL(result.url), 30000)
    } else if (mode === 'merge') {
      const progress = (p) => step('Merging PDFs…', p)
      progress(0)
      const result = await merge(
        items.map((x) => x.file),
        signal,
        progress,
        askPassword,
      )
      if (!signal.aborted) merged = prepared({ name: 'merged.pdf', ...result })
    } else {
      for (const [i, item] of items.entries()) {
        if (item.result) continue
        const progress = (p) =>
          step(
            (mode === 'convert' ? 'Converting' : 'Compressing') +
              ' ' +
              (i + 1) +
              ' of ' +
              items.length +
              '…',
            (i + p) / items.length,
          )
        progress(0)
        try {
          item.error = ''
          const data = await processFile(item, mode, level, signal, progress, {
            ask: askPassword,
          })
          if (!signal.aborted) item.result = prepared(data)
        } catch (e) {
          if (!signal.aborted) item.error = friendly(e)
        }
        if (signal.aborted) break
      }
    }
  } catch (e) {
    if (!signal.aborted) notice.textContent = friendly(e)
  } finally {
    active = null
    render()
    $('#status').textContent = signal.aborted
      ? 'Processing cancelled.'
      : items.some((x) => x.error)
        ? 'Some files could not be processed.'
        : 'Processing finished.'
  }
}
workspace.addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (!b) return
  const action = b.dataset.action,
    i = Number(b.closest('.row')?.dataset.index)
  if (action === 'cancel') return active?.abort()
  if (active) return
  if (action === 'format') {
    const all = !Number.isInteger(i)
    const items = queue()
    const choices = all ? commonOutputs(items) : items[i].outputs
    const selected = all
      ? items.every((x) => x.to === items[0].to)
        ? items[0].to
        : ''
      : items[i].to
    return pickOutput(dialog, choices, selected, (value) => {
      if (active || !choices.includes(value)) return
      for (const item of all ? items : [items[i]]) {
        if (item.to !== value) {
          clearResult(item)
          item.to = value
        }
      }
      render()
      workspace
        .querySelector((all ? '.all' : '[data-index="' + i + '"]') + ' .format-button')
        ?.focus()
    })
  }
  if (action === 'add') return pick.click()
  if (action === 'run' || action === 'zip') return run(action === 'zip')
  notice.textContent = ''
  if (action === 'up' || action === 'down') {
    const target = i + (action === 'up' ? -1 : 1)
    move(i, target)
    workspace
      .querySelector(`[data-index="${target}"] button[data-action="${action}"]:enabled`)
      ?.focus()
    return
  }
  if (action === 'remove') dispose(queue().splice(i, 1)[0])
  if (action === 'clear') queue().splice(0).forEach(dispose)
  resetMerge()
  render()
})
workspace.addEventListener('change', (e) => {
  if (active) return
  const value = e.target.value
  if (e.target.name === 'level') {
    level = value
    queue().forEach(clearResult)
  } else if (value) {
    const line = e.target.closest('.row')
    for (const item of line ? [queue()[line.dataset.index]] : queue()) {
      if (value !== item.to) {
        clearResult(item)
        item.to = value
      }
    }
  }
  render()
  if (e.target.name === 'level') workspace.querySelector('input:checked')?.focus()
  else {
    const index = e.target.closest('.row')?.dataset.index
    workspace
      .querySelector(index === undefined ? '.all select' : '[data-index="' + index + '"] select')
      ?.focus()
  }
})
workspace.ondragstart = (e) => {
  if (mode !== 'merge' || active) return e.preventDefault()
  dragIndex = Number(e.target.closest('.row').dataset.index)
  e.dataTransfer.setData('text/plain', String(dragIndex))
}
function endDrag() {
  $('#panel').classList.remove('dragging')
  workspace.querySelector('.target')?.classList.remove('target')
  dragIndex = null
}
document.ondragend = endDrag
document.ondragover = (e) => {
  e.preventDefault()
  if (active) return
  if (dragIndex != null) {
    workspace.querySelector('.target')?.classList.remove('target')
    e.target.closest('.row')?.classList.add('target')
  } else if (e.dataTransfer.types.includes('Files')) $('#panel').classList.add('dragging')
}
document.ondragleave = (e) => {
  if (!e.relatedTarget) $('#panel').classList.remove('dragging')
}
document.ondrop = (e) => {
  e.preventDefault()
  const row = e.target.closest('.row')
  if (dragIndex != null && row) move(dragIndex, Number(row.dataset.index))
  else if (e.dataTransfer.files.length) add(e.dataTransfer.files)
  endDrag()
}
$('#drop').onclick = () => pick.click()
pick.onchange = () => add(pick.files)
decorate()
for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => switchTo(b.dataset.tool)
switchTo(mode)

const dialog = $('dialog'),
  content = $('#content')
function showDialog(kind) {
  $('#dialogTitle').textContent = {
    privacy: 'Privacy',
    help: 'How it works',
    formats: 'Supported formats',
  }[kind]
  if (kind === 'formats') {
    catalog(dialog)
  } else if (kind === 'privacy') {
    content.innerHTML =
      '<p>Convert It processes files in your browser. The app does not send your files, filenames or PDF passwords to a server, store them in browser storage, or use analytics.</p><h3>What loads online?</h3><p>GitHub Pages serves the site, fonts and conversion engines. It receives ordinary web requests including your IP address. <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" target="_blank" rel="noopener noreferrer">GitHub privacy policy</a></p><h3>After conversion</h3><p>Clear a tool to remove its queue or reload the page to clear all tools. Files you download remain on your device. Conversion is not a malware scan. Only open files from sources you trust.</p><p><a href="./credits.txt" target="_blank" rel="noopener noreferrer">Third-party licenses and source</a></p>'
  } else {
    content.innerHTML =
      '<h3>Convert files</h3><p>Drop files onto the page or use Choose files. HEIC photos default to JPG. Select the output format next to a file to search for alternatives, or use Convert all to for a batch. Convert and download individually or save the batch as a ZIP.</p><h3>Compress PDFs</h3><p>Minimal prioritizes quality. Standard balances quality and size. Extreme uses image-only pages if they make the file smaller. Choose Minimal or Standard for copyable text. If a file would grow, the app keeps the original.</p><h3>Merge PDFs</h3><p>Add two or more PDFs. Drag them or use the arrows to arrange them from top to bottom, then merge and download. Bookmarks, forms and signatures may change.</p><h3>Work locally</h3><p>Keep this tab open during conversion. Each tool remembers its files until you clear it or reload the page.</p>'
  }
  dialog.showModal()
}
for (const b of document.querySelectorAll('[data-dialog]'))
  b.onclick = () => showDialog(b.dataset.dialog)
$('#close').onclick = () => dialog.close()
dialog.onclick = (e) => {
  const box = dialog.getBoundingClientRect()
  if (
    e.target === dialog &&
    (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
  )
    dialog.close()
}
