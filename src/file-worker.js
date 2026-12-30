// Each conversion has its own worker. Only the requested library is loaded.
self.onmessage = async ({ data: job }) => {
  try {
    let result
    if (job.task === 'data') {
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
