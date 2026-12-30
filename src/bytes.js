import { encoded } from './archive-formats.js'

function encode(bytes, to) {
  if (to === 'hex' && bytes.toHex) return bytes.toHex()
  if (to === 'b64' && bytes.toBase64) return bytes.toBase64()
  const chunks = []
  for (let i = 0; i < bytes.length; i += 24576) {
    const chunk = bytes.subarray(i, i + 24576)
    chunks.push(
      to === 'hex'
        ? Array.from(chunk, (x) => x.toString(16).padStart(2, '0')).join('')
        : btoa(String.fromCharCode(...chunk)),
    )
  }
  return chunks.join('')
}
function decode(text, ext) {
  text = text.replace(/\s/g, '')
  if (ext === 'hex') {
    if (text.length % 2 || /[^a-f0-9]/i.test(text))
      throw Error('Use an even number of hexadecimal digits.')
    if (Uint8Array.fromHex) return Uint8Array.fromHex(text)
    const out = new Uint8Array(text.length / 2)
    for (let i = 0; i < text.length; i += 2) out[i / 2] = parseInt(text.slice(i, i + 2), 16)
    return out
  }
  try {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text)
    return Uint8Array.from(atob(text), (s) => s.charCodeAt(0))
  } catch {
    throw Error('Invalid Base64 data.')
  }
}
export async function transcodeBytes({ file, ext, to }) {
  if (file.size > 32 * 1024 ** 2)
    throw Error('Base64 and hexadecimal conversion supports files up to 32 MiB.')
  const bytes = encoded.includes(ext)
    ? decode(await file.text(), ext)
    : new Uint8Array(await file.arrayBuffer())
  const output = encoded.includes(to) ? encode(bytes, to) : bytes
  return new Blob([output], { type: 'application/octet-stream' })
}
