// Explicitly supported file formats only. Never pass arbitrary suffixes to
// ImageMagick: its full registry includes devices, commands and URL handlers.
export const photoRaw =
  '3fr arw cr2 cr3 crw dcr dng erf fff iiq k25 kdc mdc mef mos mrw nef nrw orf pef raf raw rmf rw2 rwl sr2 srf srw x3f'
const common = 'jpg png webp pdf avif gif tiff bmp ico jxl jp2 psd svg'
const still =
  'qoi tga ppm pgm pbm pam pnm exr hdr dds dpx psb icn cur j2k j2c jpc jng jpm jps pjpeg pfm farbfeld ff fits fts fl32 aai art ase aseprite avs cal cals cin dcx hrz icb ipl miff mng mtv otb palm pcd pcds pcx ptif ras sf3 sgi six sixel sun tiff64 vda vicar viff vips vst wbmp wpg xbm xpm xv'
const other =
  'jpeg jpe jfif heic heif hif heics heifs tif apng svgz cut dcm dicom jnx jpt mac mat mpo pct pict pes pgx phm pix pwp rgf rla rle scr sct sfw tim tm2 xcf'
export const sampleOutputs = 'bgr bgra cmyk cmyka gray graya mono rgb rgba ycbcr ycbcra yuv'
export const imageInputs = [common.replace(' pdf ', ' '), other, still, photoRaw].join(' ')
export const imageOutputs = [
  common,
  still,
  'png8 png24 png32 png48 png64 bmp2 bmp3 gif87 dxt1 dxt5 eps eps2 eps3 ps ps2 ps3',
  sampleOutputs,
].join(' ')
export const aliases = {
  jpeg: 'jpg',
  jpe: 'jpg',
  jfif: 'jpg',
  tif: 'tiff',
  hif: 'heic',
  heics: 'heic',
  heifs: 'heif',
  dicom: 'dcm',
  apng: 'png',
}
