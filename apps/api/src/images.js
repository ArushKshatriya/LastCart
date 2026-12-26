import { inspectListingSafety } from './listing-safety.js'

const maxBytes = 2_000_000
const png = [137, 80, 78, 71, 13, 10, 26, 10]
const jpeg = [255, 216, 255]

/** @type {Array<[string, RegExp]>} */
const imageUnsafeRules = [
  ['nudity', /\b(?:nudity|nude|naked|nsfw|porn|pornography|explicit\s*sex|genitals?|topless|erotic|lingerie|underwear|stripper|sexual)\b/i],
  ['intoxicatives', /\b(?:alcohol|liquor|beer|wine|whisky|whiskey|vodka|rum|gin|tequila|cocktail|cigarette|vape|vaping|e-cig|tobacco|hookah|shisha|marijuana|cannabis|weed|joint|bong|syringe|narcotics?|cocaine|heroin)\b/i],
  ['firearms', /\b(?:gun|pistol|revolver|rifle|shotgun|firearm|handgun|ammunition|bullets?|grenade|bomb|explosive|knife|dagger|machete|sword|weapon)\b/i],
  ['harmful', /\b(?:gore|bloodshed|self[-\s]?harm|suicide|corpse|poison|bleach|pesticide|rat\s*poison|hazard(?:ous)?\s*chemical)\b/i],
]

function scanTextForUnsafeImage(text) {
  if (!text) return null
  const withoutNegations = String(text).replace(/\b(?:no|not|without|zero|free\s+of)\s+(?:any\s+)?(?:nudity|nude|weapons?|firearms?|guns?|alcohol|intoxicants?|drugs?|violence|gore|harmful)\b/gi, ' ')
  const listingCheck = inspectListingSafety({ name: withoutNegations, brand: '', description: '', notes: '' })
  if (listingCheck.flagged) return listingCheck.reason
  for (const [reason, rx] of imageUnsafeRules) {
    if (rx.test(withoutNegations)) return reason
  }
  return null
}

function extractEmbeddedMetadataText(bytes) {
  const limit = Math.min(bytes.byteLength, 24_000)
  let out = ''
  let run = ''
  for (let i = 0; i < limit; i++) {
    const b = bytes[i]
    if ((b >= 32 && b <= 126)) {
      run += String.fromCharCode(b)
    } else {
      if (run.length >= 4) out += run + ' '
      run = ''
    }
  }
  if (run.length >= 4) out += run
  return out
}

export async function inspectImageSafety(env, bytes) {
  const metaText = extractEmbeddedMetadataText(bytes)
  const metaFlag = scanTextForUnsafeImage(metaText)
  if (metaFlag) return { flagged: true, reason: metaFlag }

  if (!env?.AI?.run) return { flagged: false, reason: null }

  const moderationPrompt = [
    'Moderate this uploaded photo for an Indian surplus food & grocery marketplace app.',
    'Flag the image as unsafe if it depicts ANY of:',
    '1) nudity, sexual, erotic, or explicit content,',
    '2) firearms, weapons, ammunition, knives, or explosives,',
    '3) intoxicants, alcohol bottles, beer, wine, liquor, cigarettes, vapes, hookah, cannabis, or drugs,',
    '4) violence, gore, blood, poison/hazardous chemicals, or non-food offensive content.',
    'Respond ONLY with JSON: {"safe": true or false, "category": "clean" | "nudity" | "intoxicants" | "firearms" | "harmful", "reason": "brief reason"}.',
  ].join(' ')

  const imageArr = Array.from(bytes)
  for (const model of ['@cf/meta/llama-3.2-11b-vision-instruct', '@cf/unum/uform-gen2-qwen-500m']) {
    try {
      const res = await env.AI.run(model, {
        image: imageArr,
        prompt: moderationPrompt,
        max_tokens: 180,
      })
      const raw = String(res?.description ?? res?.response ?? res?.text ?? '').trim()
      if (!raw) continue
      const match = raw.match(/\{[\s\S]*\}/)
      if (match) {
        try {
          const parsed = JSON.parse(match[0])
          if (parsed.safe === false) {
            const cat = String(parsed.category || parsed.reason || 'harmful').toLowerCase()
            const mapped = cat.includes('nud') || cat.includes('sex') ? 'nudity'
              : cat.includes('intox') || cat.includes('alco') || cat.includes('drug') || cat.includes('tob') ? 'intoxicatives'
                : cat.includes('fire') || cat.includes('weap') || cat.includes('gun') ? 'firearms'
                  : 'harmful'
            return { flagged: true, reason: mapped }
          }
          if (parsed.safe === true) return { flagged: false, reason: null }
        } catch {}
      }
      const fallbackFlag = scanTextForUnsafeImage(raw)
      if (fallbackFlag) return { flagged: true, reason: fallbackFlag }
      return { flagged: false, reason: null }
    } catch (err) {
      console.error(JSON.stringify({ event: 'image_moderation_error', model, message: err instanceof Error ? err.message : String(err) }))
    }
  }
  return { flagged: false, reason: null }
}

export const validImageKey = key => /^batch\/[a-zA-Z0-9_-]{1,64}\/[a-f0-9-]{36}\.(png|jpg)$/.test(key)
export const picturePath = key => key ? `/v1/images/${key.slice(6)}` : null

export async function uploadImage(env, request, batchId, now = Date.now()) {
  const declared = Number(request.headers.get('content-length'))
  if (declared > maxBytes || !request.body) return { key: null, flagged: false, reason: null }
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
        return { key: null, flagged: false, reason: null }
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
  if (!extension) return { key: null, flagged: false, reason: null }

  const safety = await inspectImageSafety(env, bytes)
  if (safety.flagged) {
    return { key: null, flagged: true, reason: safety.reason || 'harmful' }
  }

  const contentType = extension === 'jpg' ? 'image/jpeg' : 'image/png'
  const key = `batch/${batchId}/${crypto.randomUUID()}.${extension}`
  if (env.IMAGES) {
    await env.IMAGES.put(key, bytes, { httpMetadata: { contentType } })
    return { key, flagged: false, reason: null }
  }
  await env.DB.prepare(
    'INSERT INTO batch_images(key, batch_id, content_type, data, created_at) VALUES(?,?,?,?,?)'
  ).bind(key, batchId, contentType, bytes, now).run()
  return { key, flagged: false, reason: null }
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
