// The codec runs in a disposable in-memory filesystem with fixed filenames.
importScripts('./vendor/ffmpeg-core.js')
self.onmessage = async ({ data: { file, ext, to } }) => {
  try {
    const { mediaArgs } = await import('./media-formats.js')
    const wasmURL = new URL('./vendor/ffmpeg-core.wasm', self.location.href).href
    const core = await createFFmpegCore({
      mainScriptUrlOrBlob: '#' + btoa(JSON.stringify({ wasmURL })),
    })
    const input = 'source.' + ext,
      output = 'converted.' + to
    core.FS.writeFile(input, new Uint8Array(await file.arrayBuffer()))
    core.setProgress(({ progress }) => {
      if (progress > 0 && progress <= 1) postMessage({ progress })
    })
    const code = await core.exec(...mediaArgs(ext, to))
    if (code !== 0) throw Error()
    const result = core.FS.readFile(output)
    if (!result.length) throw Error()
    postMessage({ result }, [result.buffer])
  } catch {
    postMessage({
      error:
        'Could not convert this media. Check that it has the required track and a supported codec.',
    })
  }
}
