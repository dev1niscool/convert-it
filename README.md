# Convert It

[Open Convert It](https://dev1niscool.github.io/convert-it/)

Convert local files, compress PDFs and combine documents in the browser. The static site is designed to work under a GitHub Pages project path. No conversion server, accounts or API keys are required.

## Tools

**Supported formats** lists 931 input extensions and 366 output extensions, including aliases. Type an extension such as HEIC to see its available destinations. The catalog covers different combinations for each file type. Some entries describe containers whose contents require a particular codec.

- **Convert** detects formats by filename, filters output choices, supports mixed batches, and bundles downloads in ZIP archives. Use **Supported formats** to search the current list. It is generated from [the conversion table](src/formats.js).
- **Compress PDF** rewrites PDF objects and tries smaller JPEG replacements for compatible embedded images. Standard is selected initially. Each image replacement must be smaller. Savings below 0.1% return the original with its original name. The size display uses decimal MB (1,000,000 bytes), matching Finder.
- **Merge PDF** previews the first page and page count. Drag documents or use the up and down controls, then download a single PDF.

| Preset | Maximum long edge for eligible images | JPEG quality requested | Behavior |
| --- | ---: | ---: | --- |
| Minimal | 2,500 px | 88% | Prioritize detail |
| Standard | 1,580 px | 67% | Balance quality and size |
| Extreme | 900 px | 36% | Choose the smaller of the optimized PDF and an image-only copy. |

The workflow draws on [p2r3/convert](https://github.com/p2r3/convert), [iLovePDF compression](https://www.ilovepdf.com/compress_pdf) and [iLovePDF merging](https://www.ilovepdf.com/merge_pdf). This is an independent implementation. Its settings and results are specific to this app.

### Images

HEIC and HEIF photos open directly in the browser. JPG is the default output, with PNG, WebP, PDF, TIFF, AVIF, JPEG XL and other choices available from the searchable output picker. Use **Convert all to** to change the destination for a batch. To create an HEIC or HEIF, add an image and search for the desired output. Both use 8-bit HEVC, flatten transparency onto white and support up to 64 megapixels with a maximum of 32,768 pixels per side.

PDF pages can also be saved as HEIC, HEIF, JPG, PNG, WebP, AVIF, TIFF, JPEG XL, BMP or GIF. Multi-page results download as a ZIP with numbered images. Video to HEIC or HEIF saves the first frame.

Mac icon (ICNS) imports use the largest embedded PNG or JPEG 2000 image. ICNS exports center the artwork on transparent squares from 16 to 1,024 pixels. Krita and OpenRaster imports require a stored composite image. Individual layers are omitted.

The app loads ImageMagick WebAssembly on demand for formats the browser cannot handle directly. Only the first image or composite is converted. Camera RAW support varies by camera and codec. Rendered images can lose metadata, layers, HDR information and original color profiles. SVG exports embed a bitmap. Raw pixel exports such as RGB and CMYK require the image dimensions when opened.

### Audio, video and subtitles

Select an audio format to extract a video's first audio track, a still image to save the first frame, or a video format to transcode. Animated GIF and APNG can be exported as MP4, WebM, MOV, MKV or AVI. For other image exports only the first frame is used. The supported container extensions are listed in [media-formats.js](src/media-formats.js). Codec support depends on the included FFmpeg build and the tracks in each file. Raw PCM sample formats use mono at 44.1 kHz. A .pcm input is interpreted as signed 16-bit little-endian. M4R ringtone output includes up to the first 30 seconds.

Local subtitles such as SRT, WebVTT and ASS can be converted between timed text formats. Styling and positioning can change. Tracker modules such as MOD, XM, S3M and IT render to 44.1 kHz stereo audio using libopenmpt. Modules are limited to ten minutes and 16 MiB.

### Documents, spreadsheets and archives

- **Documents** use Pandoc in a disposable, sandboxed worker for DOCX, ODT, Markdown, EPUB, PPTX, RTF, HTML and more. Heading structure and basic formatting can carry over. Layout, media and other details can change. The app drops raw markup, uses a limited set of attributes, and includes eligible embedded PNG, GIF and JPEG images in supported exports. It does not fetch external resources. Document conversions to and from PDF use plain text.
- **Source code** converts to readable listings, including highlighted HTML. The app never runs source files. Bibliography conversions include BibTeX, BibLaTeX and CSL JSON.
- **Spreadsheets** read values from the first sheet with SheetJS. Output uses a new workbook without macros, formulas, styling or embedded objects. Date cells may become ISO strings. Older workbook formats have lower limits. Structured data conversions include JSON Lines, JSON5, JSONC, YAML, TOML and INI. Use consistent column names for tables.
- **Archives** can be repacked as ZIP, 7Z, TAR, compressed TAR, CPIO and ISO 9660. Comic archives support CBZ, CB7 and CBT. A raw compressed stream becomes one file inside its new container. The app rejects unsafe paths, links, encrypted members and special entries. File permissions are reset. Conversion does not verify that files inside archives are safe to open.
- **Single-file compression** can wrap a file in gzip, bzip2, XZ, Zstandard, LZ4, Lzip, LZMA or Unix compress. Base64 and hexadecimal outputs encode the original bytes as text. A name such as table.csv.zst lets the app restore the CSV extension. Unknown or unsafe original extensions default to a binary download or repacking in a new archive.

### Models and fonts

- **3D models** use self-contained geometry. Converting OBJ, STL, PLY, glTF, GLB, FBX, 3DS, MD2, VOX or OFF exports a static mesh or a list of vertex coordinates. Animation, materials and textures are omitted. The limit is 500,000 triangles. Some outputs such as OFF, AMF, 3MF and DAE are limited to 200,000 triangles. Try binary STL or GLB for larger models.
- **Fonts** can be packed as WOFF or WOFF2, extracted or previewed as SVG outlines. Collections use the first face. OpenType conversion can change hints, ligatures, kerning and variable axes. Fonts with CFF outlines should be extracted as OTF. Check your font license before conversion or redistribution.

### Extreme compression

Extreme automatically compares an optimized PDF with an image-only copy at up to 1,050 px and 34% JPEG quality. When the image-only version is smaller, the result is marked **Flattened**. Choose Minimal or Standard to retain existing selectable text. A scan without a text layer still requires OCR.

### Large scans

The image optimizer accepts compatible JPEG and Flate images up to 100 megapixels. JPEGs are scaled during decoding where supported. Flate images are decoded a row at a time, including PNG prediction, so they do not need a full-size canvas. Compatible soft masks retain their original transparency. Extreme can render individual JPEG 2000, CMYK and other complex images and replace them with smaller RGB JPEGs while preserving page text. This conversion can change print colors. The browser's own limits still apply.

Extreme renders the original one page at a time for its image-only copy. If accelerated rendering fails, it retries with software decoding. Only complete, smaller PDFs are eligible for download. If rendering fails twice, the app reports the problem and offers a smaller native result when available.

### Protected PDFs

Use a PDF you are authorized to open and enter its password when prompted. Passwords are used locally for the current operation. The app never saves them to browser storage or sends them to a server.

- **Compress PDF** restores the original password and permissions using [qpdf's copy-encryption option](https://qpdf.readthedocs.io/en/stable/cli.html#option-copy-encryption). The size comparison includes protection. The original is kept if the protected result is larger.
- **Merge PDF** prompts for each protected input in turn and requires a password for the combined file. The new PDF uses AES-256 and its own security settings. Original per-file permissions do not carry over to the merged file.
- **Convert** opens protected PDFs with [PDF.js](https://github.com/mozilla/pdf.js). The exported image, text, DOCX and ZIP files are unprotected.

This supports standard PDF passwords. Certificate-based encryption and rights management are outside the app's scope. Keep a copy of the original.

### Limits

- Use a current browser with modules, canvas, WebAssembly and workers. Media conversion loads a large FFmpeg engine on demand. A browser can run out of memory below the nominal limits. Try smaller files or batches if this happens.
- Maximum 100 files per batch, 250 MiB each, 16 MiB each for documents, spreadsheets, source, structured data, fonts, 3D models, subtitles and tracker modules, 96 MiB each for archives, compressed files, ICNS, KRA and ORA, 350 MiB total for merging and 400 MiB for ZIP assembly (1 MiB is 1,048,576 bytes).
- PDF size reductions depend on the document. Minimal and Standard preserve selectable text. Extreme may turn text, forms and links into images. Keep original signed or interactive files. Changes may invalidate signatures and merging may discard bookmarks and form behavior.
- Single-file compression accepts up to 128 MiB. Base64 and hexadecimal conversion accept up to 32 MiB. Lower limits for individual file types still apply.
- Archive conversion supports up to 5,000 entries and 128 MiB expanded. ZIP-based documents are limited to 4,000 parts and 64 MiB expanded. Tables are limited to two million cells.
- PDF text extraction requires selectable text. Non-Latin text may render as images when creating a PDF. Video to audio requires an audio track. CSV and TSV output quote potentially executable spreadsheet formulas.

## Development

Use Node.js 24 and run these commands in the repository root.

```sh
npm ci --ignore-scripts --omit=optional
npm run build
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

In a second terminal, run the tests with Chrome or Chromium installed. Adjust CHROME_PATH for your machine. Without SITE_URL the browser tests are skipped.

```sh
SITE_URL=http://127.0.0.1:8080/ CHROME_PATH=/usr/bin/chromium npm test
```

### Rebuilding qpdf

The app ships a worker-only WebAssembly build of [qpdf 12.4.4](https://github.com/qpdf/qpdf/releases/tag/v12.4.4). No compiler is needed for normal development or deployment. To regenerate the files in `src/vendor/qpdf`, activate Emscripten 3.1.74 on Linux and run `scripts/build-qpdf.sh`. The script verifies pinned source archives before building qpdf, zlib and libjpeg-turbo. Recheck the licenses, scan the new files and rerun the browser tests after any update.

### Rebuilding libarchive

Run `scripts/build-archive.sh` with the same Emscripten version to build the worker from pinned sources. The wrapper in `scripts/archive.c` uses memory buffers and a private temporary filesystem for writers that require it. It never extracts members to disk or launches an external program.

### Rebuilding the HEIC encoder

Run `scripts/build-heic.sh` on Linux with Emscripten 3.1.74, CMake and Ninja. The script verifies the source archives for [libheif](https://github.com/strukturag/libheif) and [Kvazaar](https://github.com/ultravideo/kvazaar), then compiles and links the worker wrapper in `scripts/heic.cpp`. To relink a modified version of libheif, apply changes to the unpacked source before its CMake step. The encoder receives only pixel buffers and returns its result in memory.

## Security and privacy

Files stay in the browser. GitHub Pages receives requests for static assets. No analytics or remote conversion service is involved. Filenames are escaped in the UI. Media conversion uses fixed virtual paths, a file protocol allowlist and disposable workers. PDF conversion does not enable scripting in PDF.js. Never assume conversion makes an untrusted file safe. The app is not an antivirus scanner or PDF sanitizer.

Dependencies are version-locked. The build copies selected browser assets and licenses from installed packages alongside the vendored qpdf, libarchive, libopenmpt and HEIC worker engines. See [third-party licenses and source](src/credits.txt). When updating dependencies, check the lockfile and release sources, run npm audit and npm audit signatures, and scan both dependencies and built files with current malware definitions.
