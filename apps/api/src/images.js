const maxBytes = 2_000_000
const png = [137, 80, 78, 71, 13, 10, 26, 10]
const jpeg = [255, 216, 255]

export const validImageKey = key => /^batch\/[a-zA-Z0-9_-]{1,64}\/[a-f0-9-]{36}\.(png|jpg)$/.test(key)
export const picturePath = key => key ? `/v1/images/${key.slice(6)}` : null

export async function uploadImage(bucket, request, batchId) {
  const declared = Number(request.headers.get('content-length'))
  if (declared > maxBytes || !request.body) return null
  const reader = request.body.getReader()
  const chunks = []
  let size = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) {
        await reader.cancel()
        return null
      }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  const extension = png.every((byte, index) => bytes[index] === byte) ? 'png'
    : jpeg.every((byte, index) => bytes[index] === byte) ? 'jpg' : null
  if (!extension) return null
  const key = `batch/${batchId}/${crypto.randomUUID()}.${extension}`
  await bucket.put(key, bytes, { httpMetadata: { contentType: extension === 'jpg' ? 'image/jpeg' : 'image/png' } })
  return key
}
