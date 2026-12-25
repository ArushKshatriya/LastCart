const maxBytes = 2_000_000
const png = [137, 80, 78, 71, 13, 10, 26, 10]
const jpeg = [255, 216, 255]

export const validImageKey = key => /^batch\/[a-zA-Z0-9_-]{1,64}\/[a-f0-9-]{36}\.(png|jpg)$/.test(key)
export const picturePath = key => key ? `/v1/images/${key.slice(6)}` : null

export async function uploadImage(env, request, batchId, now = Date.now()) {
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
  const contentType = extension === 'jpg' ? 'image/jpeg' : 'image/png'
  const key = `batch/${batchId}/${crypto.randomUUID()}.${extension}`
  if (env.IMAGES) {
    await env.IMAGES.put(key, bytes, { httpMetadata: { contentType } })
    return key
  }
  await env.DB.prepare(
    'INSERT INTO batch_images(key, batch_id, content_type, data, created_at) VALUES(?,?,?,?,?)'
  ).bind(key, batchId, contentType, bytes, now).run()
  return key
}

export async function readImage(env, key) {
  if (!validImageKey(key)) return null
  const contentType = key.endsWith('.png') ? 'image/png' : 'image/jpeg'
  if (env.IMAGES) {
    const object = await env.IMAGES.get(key)
    return object ? { body: object.body, contentType } : null
  }
  const row = await env.DB.prepare('SELECT content_type AS contentType, data FROM batch_images WHERE key=?')
    .bind(key).first()
  if (!row) return null
  return { body: new Uint8Array(row.data), contentType: row.contentType }
}
