// The official libopenmpt loader is a classic script and exposes the
// Emscripten heap as a global. Isolate it from FFmpeg in a one-use worker.
const sampleRate = 44100
const frames = 4096
const durationLimit = 600
function header(size) {
  const buffer = new ArrayBuffer(44)
  const view = new DataView(buffer)
  const tag = (at, s) => new Uint8Array(buffer).set(new TextEncoder().encode(s), at)
  tag(0, 'RIFF')
  view.setUint32(4, size + 36, true)
  tag(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 2, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 4, true)
  view.setUint16(32, 4, true)
  view.setUint16(34, 16, true)
  tag(36, 'data')
  view.setUint32(40, size, true)
  return buffer
}
function render(bytes) {
  const lib = self.libopenmpt
  const source = lib._malloc(bytes.length)
  if (!source) throw Error()
  HEAPU8.set(bytes, source)
  const mod = lib._openmpt_module_create_from_memory(source, bytes.length, 0, 0, 0)
  lib._free(source)
  if (!mod) throw Error()
  const ptr = lib._malloc(frames * 4)
  if (!ptr) throw Error()
  try {
    const duration = lib._openmpt_module_get_duration_seconds(mod)
    if (!Number.isFinite(duration) || duration <= 0 || duration > durationLimit) throw Error()
    const chunks = []
    let total = 0
    while (true) {
      const count = lib._openmpt_module_read_interleaved_stereo(mod, sampleRate, frames, ptr)
      if (!count) break
      total += count
      if (total > sampleRate * (durationLimit + 1)) throw Error()
      chunks.push(HEAPU8.slice(ptr, ptr + count * 4))
      if (chunks.length % 24 === 0)
        postMessage({ progress: Math.min(0.99, total / (duration * sampleRate)) })
    }
    if (!total) throw Error()
    return new Blob([header(total * 4), ...chunks], { type: 'audio/wav' })
  } finally {
    lib._free(ptr)
    lib._openmpt_module_destroy(mod)
  }
}
self.onmessage = async ({ data: { file } }) => {
  try {
    await new Promise((resolve, reject) => {
      self.libopenmpt = {
        locateFile: () => new URL('./vendor/openmpt/libopenmpt.wasm', self.location.href).href,
        onRuntimeInitialized: resolve,
        onAbort: reject,
        printErr: () => {},
      }
      importScripts('./vendor/openmpt/libopenmpt.js')
    })
    postMessage({ result: render(new Uint8Array(await file.arrayBuffer())) })
  } catch {
    postMessage({
      error: 'Could not render this tracker module. Use a supported file up to 10 minutes long.',
    })
  }
}
