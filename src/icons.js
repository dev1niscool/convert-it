const paths = {
  convert: 'M3 7h17l-4-4m5 14H4l4 4',
  compress: 'M3 3l6 6m-6 0h6V3m12 18-6-6m0 6v-6h6M21 3l-6 6m0-6v6h6M3 21l6-6m-6 0h6v6',
  merge: 'M5 20v-3a5 5 0 0 1 2-4l5-4V3m7 17v-3a5 5 0 0 0-2-4l-5-4m-5-1 5-5 5 5',
  plus: 'M12 4v16M4 12h16',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M6 10h12q2 0 2 2v8q0 2-2 2H6q-2 0-2-2v-8q0-2 2-2Zm6 5v2',
  x: 'M6 6l12 12M6 18 18 6',
  down: 'm6 9 6 6 6-6',
  up: 'm6 15 6-6 6 6',
  file: 'M14 2H6Q4 2 4 4v16q0 2 2 2h12q2 0 2-2V8l-6-6Zm0 0v6h6M8 13h8m-8 4h5',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v3q0 2 2 2h12q2 0 2-2v-3',
  arrow: 'M3 12h18m-7-7 7 7-7 7',
  check: 'M4 13l5 5L20 6',
  grip: 'M9 6h.1M15 6h.1M9 12h.1M15 12h.1M9 18h.1M15 18h.1',
}
export function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="${name === 'grip' ? 3 : 2}"><path d="${paths[name]}"/></svg>`
}
const stickers = {
  jpg: [
    'JPG',
    '#b48aff',
    '#8152ea',
    '<rect x="16" y="19" width="32" height="24" rx="4"/><circle cx="25" cy="27" r="2" fill="white"/><path d="m17 40 8-7 6 5 8-10 9 9"/>',
  ],
  pdf: [
    'PDF',
    '#ff7973',
    '#f13b39',
    '<path d="M18 44c-5-6 29-15 29-8 0 8-21-11-16-19s4 24-9 28q-3 1-4-1Z"/>',
  ],
  mp3: [
    'MP3',
    '#50d9a1',
    '#17ac7b',
    '<path d="M26 39V21l18-4v18M26 26l18-4"/><g fill="white"><ellipse cx="21" cy="40" rx="5" ry="4"/><ellipse cx="39" cy="36" rx="5" ry="4"/></g>',
  ],
  doc: ['DOC', '#79b6ff', '#367bf2', '<path d="M19 24h26M19 32h26M19 40h17"/>'],
}
export function decorate() {
  for (const i of document.querySelectorAll('[data-icon]')) i.innerHTML = icon(i.dataset.icon)
  for (const [key, [name, light, dark, detail]] of Object.entries(stickers)) {
    document.querySelector('.' + key).innerHTML = `<svg viewBox="0 0 64 80">
    <defs><linearGradient id="${key}" x1="0" x2=".25" y1="0" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs>
    <path d="M1 10q0-9 9-9h34l19 19v50q0 9-9 9H10q-9 0-9-9Z" fill="url(#${key})"/>
    <path d="M44 1v12q0 7 7 7h12Z" fill="white" opacity=".6"/>
    <g stroke="white" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round" fill="none">${detail}</g>
    <text x="32" y="66" font-size="15" font-weight="850" fill="white" text-anchor="middle">${name}</text></svg>`
  }
}
