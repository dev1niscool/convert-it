import { cpSync, rmSync } from 'node:fs'

rmSync('dist', { recursive: true, force: true })
cpSync('src', 'dist', { recursive: true })
function copy(src, dest) {
  cpSync('node_modules/' + src, 'dist/vendor/' + dest, { recursive: true })
}
copy('@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2', 'dm-sans.woff2')
copy('@fontsource-variable/dm-sans/LICENSE', 'font-LICENSE.txt')
copy('fflate/esm/browser.js', 'fflate.js')
copy('fflate/LICENSE', 'fflate-LICENSE.txt')
copy('pdf-lib/dist/pdf-lib.esm.min.js', 'pdf-lib.js')
copy('pdf-lib/LICENSE.md', 'pdf-lib-LICENSE.md')
copy('pdfjs-dist/LICENSE', 'pdfjs-LICENSE.txt')
for (const part of ['cmaps', 'standard_fonts', 'iccs']) {
  copy('pdfjs-dist/' + part, part)
}
// Use PDF.js's compatibility build for browsers without newer JS built-ins.
for (const file of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
  copy('pdfjs-dist/legacy/build/' + file, 'build/' + file)
}
for (const part of [
  'jbig2.wasm',
  'qcms_bg.wasm',
  'openjpeg.wasm',
  'LICENSE_JBIG2',
  'LICENSE_OPENJPEG',
  'LICENSE_PDFJS_JBIG2',
  'LICENSE_PDFJS_OPENJPEG',
  'LICENSE_PDFJS_QCMS',
  'LICENSE_QCMS',
]) {
  copy('pdfjs-dist/wasm/' + part, 'wasm/' + part)
}
for (const ext of ['js', 'wasm'])
  copy('@ffmpeg/core/dist/umd/ffmpeg-core.' + ext, 'ffmpeg-core.' + ext)
copy('@ffmpeg/core/LICENSE', 'ffmpeg-LICENSE.txt')
copy('pako/LICENSE', 'pako-LICENSE.txt')
copy('tslib/LICENSE.txt', 'tslib-LICENSE.txt')
copy('@pdf-lib/upng/LICENSE', 'upng-LICENSE.txt')
copy('@pdf-lib/standard-fonts/LICENSE.md', 'standard-fonts-LICENSE.md')
// Load the 32-bit build on demand. It also runs in browsers without memory64.
copy('@imagemagick/magick-wasm/dist/index.js', 'magick.js')
copy('@imagemagick/magick-wasm/dist/x86/magick.wasm', 'magick.wasm')
for (const file of ['LICENSE', 'NOTICE'])
  copy('@imagemagick/magick-wasm/' + file, 'magick-' + file + '.txt')
