import {
  AlphaAction,
  ConfigurationFiles,
  ImageMagick,
  initializeImageMagick,
  MagickColors,
  MagickReadSettings,
  ResourceLimits,
  ColorSpace,
} from './vendor/magick.js'
import { aliases, imageInputs, imageOutputs, sampleOutputs } from './image-formats.js'

const mime = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  gif: 'image/gif',
  tiff: 'image/tiff',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  jxl: 'image/jxl',
  jp2: 'image/jp2',
  psd: 'image/vnd.adobe.photoshop',
  qoi: 'image/qoi',
  svg: 'image/svg+xml',
}
const raw = new Set(sampleOutputs.split(' '))
async function load() {
  const config = ConfigurationFiles.default
  // Input and output are byte arrays. Disable delegates, URL and script
  // coders, indirect path reads, and external filters in the library too.
  config.policy.data = config.policy.data.replace(
    '</policymap>',
    `
    <policy domain="delegate" rights="none" pattern="*"/>
    <policy domain="filter" rights="none" pattern="*"/>
    <policy domain="coder" rights="none" pattern="{URL,HTTP,HTTPS,FTP,FILE,INLINE,DATA,XML,MVG,MSL,SVG,MSVG,TEXT,LABEL,CAPTION,VIDEO,VID,EPHEMERAL,PLT,SHOW,WIN,CLIPBOARD,SCREENSHOT}"/>
  </policymap>`,
  )
  const response = await fetch(new URL('./vendor/magick.wasm', import.meta.url))
  if (!response.ok) throw Error('Unable to load the image converter. Refresh and try again.')
  await initializeImageMagick(new Uint8Array(await response.arrayBuffer()), config)
  Object.assign(ResourceLimits, {
    memory: 536870912n,
    disk: 0n,
    area: 100000000n,
    width: 32768n,
    height: 32768n,
    listLength: 128n,
    maxProfileSize: 16777216n,
    time: 100n,
  })
}

function svg(bytes, width, height) {
  // A self-contained SVG with a bitmap, no user-supplied markup.
  let encoded = ''
  for (let i = 0; i < bytes.length; i += 24576)
    encoded += btoa(String.fromCharCode(...bytes.subarray(i, i + 24576)))
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><image width="${width}" height="${height}" href="data:image/png;base64,${encoded}"/></svg>`
}

export async function transformImage({ file, ext, to }) {
  if (
    !imageInputs.split(' ').includes(ext) ||
    !imageOutputs.split(' ').includes(to) ||
    to === 'pdf'
  )
    throw Error('Unsupported image format.')
  await load()
  const bytes = new Uint8Array(await file.arrayBuffer())
  const settings = new MagickReadSettings({
    format: (aliases[ext] || ext).toUpperCase(),
    frameIndex: 0,
    frameCount: 1,
  })
  try {
    return ImageMagick.read(bytes, settings, (img) => {
      if (!img.width || !img.height || img.width * img.height > 100e6) throw Error()
      img.autoOrient()
      if (
        img.colorSpace === ColorSpace.CMYK ||
        !['tiff', 'psd', 'psb', 'exr', 'hdr', 'fits', 'pfm'].includes(to)
      )
        img.colorSpace = ColorSpace.sRGB
      img.strip()
      if (['jpg', 'pjpeg', 'bmp', 'bmp2', 'bmp3', 'jps'].includes(to) && img.hasAlpha) {
        img.backgroundColor = MagickColors.White
        img.alpha(AlphaAction.Remove)
      }
      if (['icn', 'cur', 'ico'].includes(to) && Math.max(img.width, img.height) > 256)
        img.thumbnail(256, 256)
      if (raw.has(to)) img.depth = 8
      if (['jpg', 'pjpeg', 'jps', 'webp'].includes(to)) img.quality = 93
      if (to === 'avif') img.quality = 65
      if (to === 'jxl') img.quality = 90
      const format = to === 'svg' ? 'PNG' : to.toUpperCase()
      return img.write(format, (data) => {
        if (!data.length) throw Error()
        const out = to === 'svg' ? svg(data, img.width, img.height) : data
        return new Blob([out], { type: mime[to] || 'application/octet-stream' })
      })
    })
  } catch {
    throw Error('Could not convert this image. Check its format, dimensions, and available memory.')
  }
}
