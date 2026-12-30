// Each conversion has its own worker. Only the requested library is loaded.
self.onmessage = async ({ data: job }) => {
  try {
    let result
    if (job.task === 'image') {
      const { transformImage } = await import('./advanced-images.js')
      result = await transformImage(job)
    }
    if (!result?.size) throw Error('No output was produced.')
    postMessage({ result })
  } catch (error) {
    postMessage({ error: error.message || 'This file could not be converted.' })
  }
}
