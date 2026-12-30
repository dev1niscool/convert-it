// Each conversion has its own worker. Only the requested library is loaded.
self.onmessage = async ({ data: job }) => {
  try {
    let result
    if (job.task === 'bytes') {
      const { transcodeBytes } = await import('./bytes.js')
      result = await transcodeBytes(job)
    } else if (job.task === 'mesh') {
      const { convertMesh } = await import('./meshes.js')
      result = await convertMesh(job)
    } else if (job.task === 'font') {
      const { convertFont } = await import('./fonts.js')
      result = await convertFont(job)
    } else if (job.task === 'unpackImage') {
      const { unpackImage } = await import('./image-packages.js')
      result = await unpackImage(job)
    } else if (job.task === 'icon') {
      const { createIcon } = await import('./image-packages.js')
      result = await createIcon(job.file)
    } else if (job.task === 'encodePhoto') {
      const { encodePhoto } = await import('./heic.js')
      result = await encodePhoto(job.file)
    } else if (job.task === 'data') {
      const { convertData } = await import('./data.js')
      result = await convertData(job)
    } else if (job.task === 'archive') {
      const { repack } = await import('./archives.js')
      result = await repack(job)
    } else if (job.task === 'document') {
      const { documentConvert } = await import('./documents.js')
      result = await documentConvert(job)
    } else if (job.task === 'image') {
      const { transformImage } = await import('./advanced-images.js')
      result = await transformImage(job)
    }
    if (!result?.size) throw Error('No output was produced.')
    postMessage({ result })
  } catch (error) {
    postMessage({ error: error.message || 'This file could not be converted.' })
  }
}
