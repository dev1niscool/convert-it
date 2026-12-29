# Convert It

[Open Convert It](https://dev1niscool.github.io/convert-it/)

Convert local files, compress PDFs and combine documents in the browser. The static site is designed to work under a GitHub Pages project path. No conversion server, accounts or API keys are required.

## Tools

- **Convert** detects formats by filename, filters output choices, supports mixed batches, and bundles downloads in ZIP archives. Use **Supported formats** to search the current list. It is generated from [the conversion table](src/formats.js).
- **Compress PDF** rewrites PDF objects and tries smaller JPEG replacements for compatible embedded images. Standard is selected initially. Each image replacement must be smaller, and the original file is returned if the finished document would grow.
- **Merge PDF** previews the first page and page count. Drag documents or use the up and down controls, then download a single PDF.

| Preset | Maximum long edge for eligible images | JPEG quality requested | Behavior |
| --- | ---: | ---: | --- |
| Minimal | 2,500 px | 88% | Prioritize detail |
| Standard | 1,580 px | 67% | Balance quality and size |
| Extreme | 900 px | 36% | Also try a flattened copy at up to 1,050 px per page and 34% JPEG quality. Use the smaller result. |

The workflow draws on [p2r3/convert](https://github.com/p2r3/convert), [iLovePDF compression](https://www.ilovepdf.com/compress_pdf) and [iLovePDF merging](https://www.ilovepdf.com/merge_pdf). This is an independent implementation. Its settings and results are specific to this app.

### Limits

- Use a current browser with modules, canvas, WebAssembly and workers. Media conversion loads a large FFmpeg engine on demand. A browser can run out of memory below the nominal limits. Try smaller files or batches if this happens.
- Maximum 100 files per batch, 250 MB each, 16 MB each for text, Word and structured data, 350 MB total for merging and 400 MB for ZIP assembly.
- PDF size reductions depend on the document. Minimal and Standard preserve selectable text. Extreme may rasterize text, forms and links. Keep original signed or interactive files. Changes may invalidate signatures and merging may discard bookmarks and form behavior. Unlock encrypted PDFs first.
- DOCX and Markdown use plain text. PDF text extraction requires selectable text. Non-Latin text may render as images when creating a PDF. Animated image inputs use the first frame. Video to audio requires an audio track. CSV and TSV output quote potentially executable spreadsheet formulas.

## Development

Use Node.js 24 and run these commands in the repository root.

```sh
npm ci --ignore-scripts --omit=optional
npm run build
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

In a second terminal, run the tests with Chrome or Chromium installed. Adjust CHROME_PATH for your machine. Without SITE_URL the browser test is skipped.

```sh
SITE_URL=http://127.0.0.1:8080/ CHROME_PATH=/usr/bin/chromium npm test
```

## Security and privacy

Files stay in the browser. GitHub Pages receives requests for static assets. No analytics or remote conversion service is involved. Filenames are escaped in the UI. Media conversion uses fixed virtual paths, a file protocol allowlist and disposable workers. PDF conversion does not enable scripting in PDF.js. Never assume conversion makes an untrusted file safe. The app is not an antivirus scanner or PDF sanitizer.

Dependencies are version-locked. The build copies selected browser assets and licenses from installed packages. See [third-party licenses and source](src/credits.txt). When updating dependencies, check the lockfile and release sources, run npm audit and npm audit signatures, and scan both dependencies and built files with current malware definitions.
