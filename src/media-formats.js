// Container and codec choices match this site's single-thread FFmpeg build.
// The worker accepts only these destinations, never user-supplied options.
export const rawPCM =
  's8 u8 s16le s16be u16le u16be s24le s24be u24le u24be s32le s32be u32le u32be f32le f32be f64le f64be'
const audio = {
  mp3: 'libmp3lame mp3 -b:a 192k',
  wav: 'pcm_s16le wav',
  flac: 'flac flac',
  ogg: 'libvorbis ogg -q:a 5',
  m4a: 'aac ipod -b:a 192k',
  opus: 'libopus opus -b:a 128k',
  aac: 'aac adts -b:a 192k',
  aiff: 'pcm_s16be aiff',
  wma: 'wmav2 asf -b:a 192k',
  m4b: 'aac ipod -b:a 128k',
  mka: 'flac matroska',
  weba: 'libopus webm',
  caf: 'pcm_s16le caf',
  mp2: 'mp2 mp2 -ar 48000 -b:a 192k',
  ac3: 'ac3 ac3 -ar 48000 -b:a 256k',
  eac3: 'eac3 eac3 -ar 48000 -b:a 256k',
  au: 'pcm_s16be au',
  voc: 'pcm_u8 voc -ac 1 -ar 22050',
  w64: 'pcm_s24le w64',
  wv: 'wavpack wv',
  tta: 'tta tta',
  dts: 'dca dts -strict -2 -ar 48000 -b:a 768k',
  adx: 'adpcm_adx adx',
  ast: 'pcm_s16be_planar ast',
  aptx: 'aptx aptx -ar 48000 -ac 2',
  aptxhd: 'aptx_hd aptx_hd -ar 48000 -ac 2',
  sbc: 'sbc sbc -ar 44100',
  mlp: 'mlp mlp -strict -2 -ar 48000 -ac 2',
  truehd: 'truehd truehd -strict -2 -ar 48000 -ac 2',
  mmf: 'adpcm_yamaha mmf -ar 8000 -ac 1',
  g722: 'g722 g722 -ar 16000 -ac 1',
  g726: 'g726 g726 -ar 8000 -ac 1 -b:a 32k',
  g726le: 'g726le g726le -ar 8000 -ac 1 -b:a 32k',
  g723: 'g723_1 g723_1 -ar 8000 -ac 1 -b:a 6300',
  alaw: 'pcm_alaw alaw -ac 1 -ar 8000',
  mulaw: 'pcm_mulaw mulaw -ac 1 -ar 8000',
  dfpwm: 'dfpwm dfpwm -ac 1 -ar 48000',
  latm: 'aac latm',
  sox: 'pcm_s32le sox',
  ircam: 'pcm_f32le ircam',
  spdif: 'ac3 spdif -ar 48000 -b:a 256k',
  rso: 'pcm_u8 rso -ac 1 -ar 8000',
  vidc: 'pcm_vidc vidc -ac 1 -ar 8000',
  kvag: 'adpcm_ima_ssi kvag -ac 1',
  alp: 'adpcm_ima_alp alp -ar 22050 -ac 1',
  apm: 'adpcm_ima_apm apm',
  wsaud: 'adpcm_ima_ws wsaud -ac 1',
  alac: 'alac ipod',
  m4r: 'aac ipod -b:a 192k -t 30',
  f4a: 'aac f4v -b:a 192k',
  oga: 'libvorbis ogg -q:a 5',
  aif: 'pcm_s16be aiff',
  aifc: 'pcm_s16le aiff',
  pcm: 'pcm_s16le s16le -ac 1 -ar 44100',
  sln: 'pcm_s16le s16le -ac 1 -ar 8000',
  sln16: 'pcm_s16le s16le -ac 1 -ar 16000',
  sln48: 'pcm_s16le s16le -ac 1 -ar 48000',
  ra: 'real_144 rm -ar 8000 -ac 1',
  daud: 'pcm_s24daud daud -ar 96000 -ac 6',
  argo_asf: 'adpcm_argo argo_asf -ar 22050 -ac 1',
  ec3: 'eac3 eac3 -ar 48000 -b:a 256k',
  aptx_hd: 'aptx_hd aptx_hd -ar 48000 -ac 2',

  ...Object.fromEntries(
    rawPCM.split(' ').map((key) => [key, 'pcm_' + key + ' ' + key + ' -ac 1 -ar 44100']),
  ),
}
const video = {
  mp4: 'libx264 aac mp4',
  webm: 'libvpx libopus webm -deadline realtime -cpu-used 6',
  mov: 'libx264 aac mov',
  mkv: 'libx264 aac matroska',
  avi: 'mpeg4 libmp3lame avi -q:v 4',
  gif: 'gif - gif',
  m4v: 'libx264 aac mp4',
  mpg: 'mpeg1video mp2 mpeg -r 25 -q:v 4 -ar 44100',
  mpeg: 'mpeg2video mp2 mpeg -r 25 -q:v 4 -ar 48000',
  wmv: 'wmv2 wmav2 asf -q:v 4',
  flv: 'libx264 aac flv',
  '3gp': 'libx264 aac 3gp',
  '3g2': 'libx264 aac 3g2',
  ogv: 'libtheora libvorbis ogv -q:v 6',
  ts: 'libx264 aac mpegts',
  m2ts: 'libx264 ac3 mpegts -mpegts_m2ts_mode 1 -ar 48000',
  asf: 'wmv2 wmav2 asf -q:v 4',
  f4v: 'libx264 aac f4v',
  vob: 'mpeg2video ac3 vob -r 25 -ar 48000 -q:v 4',
  nut: 'mpeg4 pcm_s16le nut -q:v 3',
  ivf: 'libvpx - ivf -deadline realtime -cpu-used 6',
  h264: 'libx264 - h264',
  m1v: 'mpeg1video - mpeg1video -r 25 -q:v 4',
  m2v: 'mpeg2video - mpeg2video -r 25 -q:v 4',
  mjpg: 'mjpeg - mjpeg -q:v 4',
  y4m: 'wrapped_avframe - yuv4mpegpipe',
  apng: 'apng - apng -plays 0',
  webp: 'libwebp_anim - webp -loop 0',
  ismv: 'libx264 aac ismv',
  rm: 'rv10 real_144 rm -ar 8000 -ac 1',
  mts: 'libx264 ac3 mpegts -ar 48000',
  mxf: 'mpeg2video pcm_s16le mxf -r 25 -ar 48000 -q:v 3',
  smjpeg: 'mjpeg pcm_s16le smjpeg -q:v 4',
  dv: 'dvvideo pcm_s16le dv -r 25 -ar 48000 -ac 2',
  roq: 'roqvideo roq_dpcm roq -r 30 -ar 22050',
  h261: 'h261 - h261 -r 30000/1001',
  h263: 'h263 - h263 -r 25',
  dirac: 'vc2 - dirac -strict -2',
  flm: 'rawvideo - filmstrip -pix_fmt rgba',
  dnxhd: 'dnxhd - dnxhd -pix_fmt yuv422p -r 25 -b:v 90M',
  gxf: 'mpeg2video pcm_s16le gxf -r 25 -ar 48000 -ac 1 -q:v 3',
  dvd: 'mpeg2video ac3 dvd -r 25 -ar 48000 -q:v 3',
  svcd: 'mpeg2video mp2 svcd -r 25 -ar 44100 -q:v 4',
  vcd: 'mpeg1video mp2 vcd -r 25 -ar 44100 -b:v 1150k',
  wtv: 'mpeg2video ac3 wtv -r 25 -ar 48000 -q:v 4',
  amv: 'amv adpcm_ima_amv amv -r 15 -ar 22050 -ac 1 -block_size 1470 -pix_fmt yuvj420p',
  cpk: 'cinepak pcm_s16be_planar film_cpk -ar 22050 -ac 1',
  psp: 'libx264 aac psp -r 30 -ac 2 -ar 44100',
  a64: 'a64multi - a64 -pix_fmt gray',
  m2t: 'mpeg2video mp2 mpegts -r 25 -ar 48000 -q:v 3',
  mjpeg: 'mjpeg - mjpeg -q:v 4',
  '3gpp': 'libx264 aac 3gp',
  '3gpp2': 'libx264 aac 3g2',
  mj2: 'jpeg2000 - mov -brand mjp2 -tag:v mjp2',
}
const frames = {
  jpg: 'mjpeg',
  jls: 'jpegls',
  xwd: 'xwd',
  pix: 'alias_pix',
  phm: 'phm',
  png: 'png',
  bmp: 'bmp',
  tiff: 'tiff',
  qoi: 'qoi',
  jp2: 'jpeg2000',
  tga: 'targa',
  pcx: 'pcx',
  ppm: 'ppm',
  pam: 'pam',
  exr: 'exr',
  dpx: 'dpx',
}
const subs = {
  srt: 'srt srt',
  vtt: 'webvtt webvtt',
  ass: 'ass ass',
  ssa: 'ssa ass',
  lrc: 'srt lrc',
  ttml: 'ttml ttml',
}
export const audioOutputs = Object.keys(audio).join(' ')
export const videoOutputs = [
  ...Object.keys(video).slice(0, 6),
  'mp3',
  'wav',
  ...Object.keys(video).slice(6),
  ...Object.keys(frames),
  ...Object.keys(audio).slice(2),
].join(' ')
export const stillOutputs = Object.keys(frames)
export const subOutputs = Object.keys(subs).join(' ')
const words = (s) => [...new Set(s.trim().split(/\s+/))].join(' ')
// Local containers and elementary streams. No playlists, device inputs or
// scripts. Some containers may hold tracks this FFmpeg build cannot decode.
export const audioInputs =
  words(`mp3 wav m4a aac flac ogg oga opus aiff aif aifc wma alac m4b m4r f4a argo_asf adts weba mka
 au snd ac3 eac3 ec3 mp1 mp2 mpga mpa m2a mpc mpc8 mpp ape tak wv tta shn mlp truehd thd dts dtshd dtsma dca spdif
 caf w64 wave bwf rf64 amb voc ircam sf sox wve gsm toast g722 g723 g726 g726le g728 g729 ilbc lbc sbc aptx aptxhd aptx_hd amr awb amrnb amrwb msbc
 alaw mulaw ulaw al ul sw uw sb ub pcm sln sln16 sln48 dfpwm latm loas adx ast dff dsf wsd dss qcp qoa ra spx vqf vql vqe oma omg aa3 at3 atrac3
 8svx 16sv iff acm act adf adp dtk ads ss2 aea afc aix alp apc apm avr bcstm bfstm brstm binka bonk 302 daud dcstr derf epaf fap fsb fwse genh hca hcom iss kvag mca mmf msf mtaf musx nsp osq pvf redspark rka rsd rso scd sdns sds sdx sol sph nist sphere svag vag vidc vpk way wady wsaud wavarc wa xa xmd xvag xwma ${rawPCM}`)
export const videoInputs =
  words(`mp4 mov webm mkv avi m4v dvd vcd svcd psp mpg mpeg wmv flv 3gp 3g2 3gpp 3gpp2 qt f4v m2t m2ts mts ts tp trp tts mpegts vob vro tod m1v m2v mpv mpv2 mpe mpeg1 mpeg2 mpeg4 ogv ogm ogx mk3d av1 avc h26l h264 264 hevc h265 265 h261 h263 vvc h266 266 obu ivf y4m yuv4mpegpipe mj2 mjpeg mjpg mxf gxf dv dvr-ms dvr rm rmvb rmhd asf wtv ismv ism nut nuv amv roq flm smjpeg dirac drc dnxhd dnxhr vc1 vc1test
 3dostr 4xm anm avs2 avs3 bfi bik bk2 bink bmv c93 cdxl cdg cine dfa dhav dav dxa ea ea_cdata cpk fli flc flic frm gdv hnm hxvs idcin idf ifv ipu iv8 ivr jv kux lmlm4 lvf lxf mgsts mlv mm mods moflex mve mv mvi mxg nc nsv paf pdv pmp pva r3d rl2 rpl sdr2 ser sga siff imx smk smush san str thp tmv ty usm vmd viv vivo vqa wsvqa xmv yop`)
export const subInputs = words(
  'srt vtt webvtt ass ssa lrc smi sami sub scc mpl2 mpl pjs jss aqt rt sbv subviewer mpsub',
)
const forced = {
  jls: 'jpegls_pipe',
  xwd: 'xwd_pipe',
  dtk: 'adp',
  ss2: 'ads',
  al: 'alaw -ac 1 -ar 8000',
  ul: 'mulaw -ac 1 -ar 8000',
  sb: 's8 -ac 1 -ar 44100',
  ub: 'u8 -ac 1 -ar 44100',
  sw: 's16le -ac 1 -ar 44100',
  uw: 'u16le -ac 1 -ar 44100',
  pcm: 's16le -ac 1 -ar 44100',
  sln: 's16le -ac 1 -ar 8000',
  sln16: 's16le -ac 1 -ar 16000',
  sln48: 's16le -ac 1 -ar 48000',
  alaw: 'alaw -ac 1 -ar 8000',
  mulaw: 'mulaw -ac 1 -ar 8000',
  ulaw: 'mulaw -ac 1 -ar 8000',
  g726: 'g726',
  g726le: 'g726le',
  g723: 'g723_1',
  g722: 'g722',
  g728: 'g728',
  g729: 'g729',
  aptx: 'aptx',
  aptxhd: 'aptx_hd',
  aptx_hd: 'aptx_hd',
  dfpwm: 'dfpwm -ar 48000 -ac 1',
  amrnb: 'amrnb',
  amrwb: 'amrwb',
  vidc: 'vidc',
  daud: 'daud',
  ...Object.fromEntries(rawPCM.split(' ').map((key) => [key, key + ' -ac 1 -ar 44100'])),
  jss: 'jacosub',
  aqt: 'aqtitle',
  mpl: 'mpl2',
  mpl2: 'mpl2',
  smi: 'sami',
  sbv: 'subviewer',
  subviewer: 'subviewer',
  webvtt: 'webvtt',
}
export function mediaArgs(ext, to) {
  const input = Object.hasOwn(forced, ext) ? ['-f', ...forced[ext].split(' ')] : []
  const args = [
    '-protocol_whitelist',
    'file',
    ...input,
    '-i',
    'source.' + ext,
    '-map_metadata',
    '-1',
    '-map_chapters',
    '-1',
  ]
  if (Object.hasOwn(audio, to)) {
    const [codec, format, ...extra] = audio[to].split(' ')
    args.push('-map', '0:a:0', '-vn', '-c:a', codec, ...extra, '-f', format)
  } else if (Object.hasOwn(subs, to)) {
    const [codec, format] = subs[to].split(' ')
    args.push('-map', '0:s:0', '-c:s', codec, '-f', format)
  } else if (Object.hasOwn(frames, to)) {
    args.push(
      '-map',
      '0:v:0',
      '-an',
      '-frames:v',
      '1',
      '-c:v',
      frames[to],
      '-f',
      'image2',
      '-update',
      '1',
    )
  } else if (Object.hasOwn(video, to)) {
    const [codec, sound, format, ...extra] = video[to].split(' ')
    const special = {
      gif: 'fps=12,scale=min(640\\,iw):-1:flags=lanczos',
      dv: 'scale=720:576:force_original_aspect_ratio=decrease,pad=720:576:(ow-iw)/2:(oh-ih)/2,setsar=16/15',
      h263: 'scale=352:288:force_original_aspect_ratio=decrease,pad=352:288:(ow-iw)/2:(oh-ih)/2',
      h261: 'scale=352:288:force_original_aspect_ratio=decrease,pad=352:288:(ow-iw)/2:(oh-ih)/2',
      roq: 'pad=ceil(iw/16)*16:ceil(ih/16)*16',
      dnxhd: 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2',
      gxf: 'scale=720:576:force_original_aspect_ratio=decrease,pad=720:576:(ow-iw)/2:(oh-ih)/2',
      dvd: 'scale=720:576:force_original_aspect_ratio=decrease,pad=720:576:(ow-iw)/2:(oh-ih)/2',
      svcd: 'scale=480:576:force_original_aspect_ratio=decrease,pad=480:576:(ow-iw)/2:(oh-ih)/2',
      vcd: 'scale=352:288:force_original_aspect_ratio=decrease,pad=352:288:(ow-iw)/2:(oh-ih)/2',
      amv: 'scale=160:128:force_original_aspect_ratio=decrease,pad=160:128:(ow-iw)/2:(oh-ih)/2',
      psp: 'scale=480:272:force_original_aspect_ratio=decrease,pad=480:272:(ow-iw)/2:(oh-ih)/2',
      a64: 'scale=320:200:force_original_aspect_ratio=decrease,pad=320:200:(ow-iw)/2:(oh-ih)/2',
    }
    args.push('-map', '0:v:0', '-c:v', codec, '-vf', special[to] || 'pad=ceil(iw/2)*2:ceil(ih/2)*2')
    if (!['gif', 'apng', 'webp', 'flm', 'dnxhd', 'amv', 'a64', 'cpk'].includes(to))
      args.push('-pix_fmt', ['mjpg', 'mjpeg', 'smjpeg'].includes(to) ? 'yuvj420p' : 'yuv420p')
    if (codec === 'libx264') args.push('-preset', 'ultrafast', '-crf', '23')
    if (sound === '-') args.push('-an')
    else args.push('-map', '0:a:0?', '-c:a', sound)
    args.push(...extra, '-f', format)
  } else throw Error('Unsupported media format.')
  return [...args, 'converted.' + to]
}
