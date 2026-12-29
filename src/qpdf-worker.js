// One job per dedicated worker. The configuration and PDFs stay in the
// worker's in-memory filesystem. Never forward qpdf diagnostics or passwords.
let invalidPassword = false
const diagnostics = (line) => {
  if (/invalid password/i.test(String(line))) invalidPassword = true
}
importScripts('./vendor/qpdf/qpdf.js')
self.onmessage = async ({ data: { task, file, password, source } }) => {
  try {
    const qpdf = await Module({
      noInitialRun: true,
      print: diagnostics,
      printErr: diagnostics,
      locateFile: () => new URL('./vendor/qpdf/qpdf.wasm', self.location.href).href,
    })
    const fs = qpdf.FS
    fs.writeFile('input.pdf', new Uint8Array(await file.arrayBuffer()))
    const job = { inputFile: 'input.pdf', outputFile: 'output.pdf' }
    switch (task) {
      case 'open':
        job.password = password
        job.decrypt = ''
        break
      case 'restore':
        fs.writeFile('protected.pdf', new Uint8Array(await source.arrayBuffer()))
        job.copyEncryption = 'protected.pdf'
        job.encryptionFilePassword = password
        break
      case 'protect':
        if (!password) throw Error()
        job.encrypt = { '256bit': {}, userPassword: password, ownerPassword: password }
        break
      case 'optimize':
        job.objectStreams = 'generate'
        job.recompressFlate = ''
        job.compressionLevel = '9'
        break
      default:
        throw Error()
    }
    fs.writeFile('job.json', JSON.stringify(job))
    const status = qpdf.callMain(['--job-json-file=job.json'])
    if (status !== 0 && status !== 3) throw Error()
    const result = fs.readFile('output.pdf')
    if (!result.length) throw Error()
    postMessage({ result }, [result.buffer])
  } catch {
    postMessage({
      error: invalidPassword
        ? 'Incorrect PDF password.'
        : task === 'open'
          ? 'Unable to open this PDF. Check the password and encryption type.'
          : 'Could not save this PDF securely. No output was released.',
      invalidPassword,
    })
  }
}
