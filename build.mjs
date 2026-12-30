import { cpSync, rmSync, readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'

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

// Pandoc runs in a private in-memory WASI instance. Keep the large engine
// separate and compress it here so Pages doesn't need dynamic compression.
for (const file of readdirSync('node_modules/@bjorn3/browser_wasi_shim/dist')) {
  if (file.endsWith('.js')) copy('@bjorn3/browser_wasi_shim/dist/' + file, 'wasi/' + file)
}
for (const license of ['LICENSE-MIT', 'LICENSE-APACHE'])
  copy('@bjorn3/browser_wasi_shim/' + license, 'wasi/' + license + '.txt')
const pandoc = 'node_modules/pandoc-wasm/src/'
const core = readFileSync(pandoc + 'core.js', 'utf8')
writeFileSync(
  'dist/vendor/pandoc.js',
  core.replace('"@bjorn3/browser_wasi_shim"', '"./wasi/index.js"'),
)
writeFileSync(
  'dist/vendor/pandoc.wasm.gz',
  gzipSync(readFileSync(pandoc + 'pandoc.wasm'), { level: 6 }),
)
copy('pandoc-wasm/LICENSE', 'pandoc-LICENSE.txt')

cpSync('node_modules/confbox/dist', 'dist/vendor/confbox', {
  recursive: true,
  filter: (src) => !src.endsWith('.d.mts') && !src.endsWith('.gz'),
})
copy('confbox/LICENSE', 'confbox/LICENSE.txt')
writeFileSync(
  'dist/vendor/confbox/THIRD-PARTY-LICENSES.md',
  gunzipSync(readFileSync('node_modules/confbox/dist/THIRD-PARTY-LICENSES.md.gz')),
)

// Browser modules match SheetJS CE's signed npm distribution and 0.20.3 CDN tarball.
copy('@e965/xlsx/xlsx.mjs', 'sheet/xlsx.mjs')
copy('@e965/xlsx/dist/cpexcel.full.mjs', 'sheet/cpexcel.full.mjs')
copy('@e965/xlsx/dist/xlsx.zahl.mjs', 'sheet/numbers.mjs')
copy('@e965/xlsx/LICENSE', 'sheet/LICENSE.txt')

copy('opentype.js/dist/opentype.min.mjs', 'font/opentype.mjs')
copy('opentype.js/LICENSE', 'font/opentype-LICENSE.txt')
copy('woff2-encoder/dist/index.js', 'font/woff2.js')
copy('woff2-encoder/LICENSE', 'font/woff2-encoder-LICENSE.txt')
// Only the geometry-related Three.js modules are shipped. Reuse fflate
// and use relative module paths so the worker never needs a CDN.
copy('three/build/three.core.js', 'three/three.core.js')
copy('three/LICENSE', 'three/LICENSE.txt')
const geometry = {
  loaders: [
    'OBJLoader',
    'STLLoader',
    'PLYLoader',
    'GLTFLoader',
    'FBXLoader',
    'TDSLoader',
    'VOXLoader',
    'MD2Loader',
  ],
  exporters: ['OBJExporter', 'STLExporter', 'PLYExporter', 'GLTFExporter', 'USDZExporter'],
  utils: ['SkeletonUtils', 'BufferGeometryUtils'],
  curves: ['NURBSCurve', 'NURBSUtils'],
}
for (const [dir, files] of Object.entries(geometry)) {
  mkdirSync('dist/vendor/three/' + dir, { recursive: true })
  for (const name of files) {
    const file = dir + '/' + name + '.js'
    const text = readFileSync('node_modules/three/examples/jsm/' + file, 'utf8')
    writeFileSync(
      'dist/vendor/three/' + file,
      text
        .replaceAll("from 'three'", "from '../three.core.js'")
        .replaceAll("'../libs/fflate.module.js'", "'../../fflate.js'"),
    )
  }
}
