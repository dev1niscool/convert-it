// Compressed TAR is explicit so a multi-file result always has the correct suffix.
export const archives = {
  zip: ['zip'],
  '7z': ['7zip'],
  tar: ['pax_restricted'],
  'tar.gz': ['pax_restricted', 'gzip'],
  'tar.xz': ['pax_restricted', 'xz'],
  'tar.bz2': ['pax_restricted', 'bzip2'],
  'tar.zst': ['pax_restricted', 'zstd'],
  'tar.lz4': ['pax_restricted', 'lz4'],
  'tar.lz': ['pax_restricted', 'lzip'],
  'tar.lzma': ['pax_restricted', 'lzma'],
  'tar.z': ['pax_restricted', 'compress'],
  cpio: ['cpio_newc'],
  iso: ['iso9660'],
}
export const streams = 'gz gzip bz2 bzip2 xz zst zstd lz4 lz lzip lzma z uu uue'.split(' ')
const types = Object.keys(archives).join(' ')
const inputs =
  'rar tgz txz tbz tbz2 tzst tlz taz cab ar a deb udeb ipk rpm lha lzh warc jar war ear xpi zipx odc pax gtar'
export const compression = {
  gz: 'gzip',
  bz2: 'bzip2',
  xz: 'xz',
  zst: 'zstd',
  lz4: 'lz4',
  lz: 'lzip',
  lzma: 'lzma',
  z: 'compress',
}
export const wrapping = [...Object.keys(compression), 'b64', 'hex']
export const encoded = ['b64', 'base64', 'hex']
export const archiveGroups = [
  ['Archives', types + ' ' + inputs, types],
  ['Compressed files', streams.join(' '), types + ' bin'],
  ['Binary data', 'bin ' + encoded.join(' '), 'bin ' + wrapping.join(' ')],
  ['Comic archives', 'cbz cbr cb7 cbt', 'cbz cb7 cbt zip 7z tar'],
]

export function originalExtension(name) {
  const parts = name.toLowerCase().split('.')
  const ext = parts.at(-2)
  if (parts.length < 3 || !(streams.includes(parts.at(-1)) || encoded.includes(parts.at(-1))))
    return ''
  return [
    'bin',
    'jpg',
    'jpeg',
    'png',
    'heic',
    'heif',
    'tif',
    'tiff',
    'avif',
    'webp',
    'gif',
    'pdf',
    'txt',
    'csv',
    'tsv',
    'json',
    'md',
    'mp3',
    'mp4',
    'wav',
    'opus',
    'flac',
    'mov',
    'docx',
    'xlsx',
    'odt',
    'ods',
    'zip',
  ].includes(ext)
    ? ext
    : ''
}
