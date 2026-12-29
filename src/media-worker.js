// The codec runs in a disposable in-memory filesystem with fixed filenames.
importScripts('./vendor/ffmpeg-core.js')
const codecs = {
  mp3: ['-c:a', 'libmp3lame', '-b:a', '192k'],
  wav: ['-c:a', 'pcm_s16le'],
  flac: ['-c:a', 'flac'],
  m4a: ['-c:a', 'aac'],
  aac: ['-c:a', 'aac'],
  ogg: ['-c:a', 'libvorbis'],
  opus: ['-c:a', 'libopus'],
  gif: ['-vf', 'fps=12,scale=min(640\\,iw):-1:flags=lanczos', '-an'],
  webm: ['-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '6', '-c:a', 'libopus'],
  avi: ['-c:v', 'mpeg4', '-q:v', '4', '-c:a', 'libmp3lame'],
}
self.onmessage = async ({ data: { file, ext, to } }) => {
  try {
    const wasmURL = new URL('./vendor/ffmpeg-core.wasm', self.location.href).href
    const core = await createFFmpegCore({
      mainScriptUrlOrBlob: '#' + btoa(JSON.stringify({ wasmURL })),
    })
    const input = 'source.' + ext,
      output = 'converted.' + to
    core.FS.writeFile(input, new Uint8Array(await file.arrayBuffer()))
    const audio = ['mp3', 'wav', 'flac', 'ogg', 'opus', 'm4a', 'aac'].includes(to)
    const codec = codecs[to] || [
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '23',
      '-c:a',
      'aac',
    ]
    const streams = audio ? ['-map', '0:a:0', '-vn'] : ['-map', '0:v:0', '-map', '0:a:0?']
    const scale =
      audio || to === 'gif' ? [] : ['-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-pix_fmt', 'yuv420p']
    core.setProgress(({ progress }) => {
      if (progress > 0 && progress <= 1) postMessage({ progress })
    })
    const code = await core.exec(
      '-protocol_whitelist',
      'file',
      '-i',
      input,
      ...streams,
      '-map_metadata',
      '-1',
      ...scale,
      ...codec,
      output,
    )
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
