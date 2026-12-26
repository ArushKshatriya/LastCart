import { formatShopAddress, parseShopTimings, rankSimilarDeals } from '@lastcart/shared'
import { picturePath } from './images.js'

const BGE_MODEL = '@cf/baai/bge-small-en-v1.5'
const HF_DEFAULT_URL = 'https://router.huggingface.co/hf-inference/models/BAAI/bge-small-en-v1.5/pipeline/feature-extraction'
const MAX_CACHE_ENTRIES = 600
const AI_TIMEOUT_MS = 2200

/** In-isolate embedding cache so repeated taps consume 0 extra AI credits/neurons. */
const embeddingCache = new Map()

function cacheSet(key, vec) {
  if (!key || !Array.isArray(vec) || !vec.length) return
  if (embeddingCache.has(key)) embeddingCache.delete(key)
  embeddingCache.set(key, vec)
  if (embeddingCache.size > MAX_CACHE_ENTRIES) {
    const firstKey = embeddingCache.keys().next().value
    if (firstKey !== undefined) embeddingCache.delete(firstKey)
  }
}

function parseJsonArray(raw) {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function formatShopRating(up, total) {
  if (!total || total <= 0) return null
  return { up: Number(up ?? 0), total: Number(total), scorePercent: Math.round(100 * Number(up ?? 0) / Number(total)) }
}

function hydrateDeal(row) {
  const { imageKey, addressJson, dietaryTags, ratingTotal, ratingUp, ...item } = row
  const timings = parseShopTimings(addressJson)
  return {
    ...item,
    dietary: parseJsonArray(dietaryTags),
    shopRating: formatShopRating(ratingUp, ratingTotal),
    imagePath: picturePath(imageKey),
    shopAddress: formatShopAddress(addressJson),
    shopOpenTime: timings.openTime,
    shopCloseTime: timings.closeTime,
  }
}

function itemSemanticText(deal) {
  const cat = deal.category && deal.category !== 'Other' ? ` (${deal.category})` : ''
  const desc = deal.description ? ` - ${String(deal.description).slice(0, 70)}` : ''
  return `${String(deal.name ?? '').trim()}${cat}${desc}`.trim()
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i++) {
    const av = a[i]
    const bv = b[i]
    dot += av * bv
    normA += av * av
    normB += bv * bv
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB)
  return denom > 0 ? dot / denom : 0
}

function normalizeVector(raw) {
  if (!Array.isArray(raw) || !raw.length) return null
  // Handle token-level 2D matrix responses by mean pooling
  if (Array.isArray(raw[0])) {
    const dims = raw[0].length
    if (!dims) return null
    const pooled = new Array(dims).fill(0)
    for (const tokenVec of raw) {
      for (let i = 0; i < dims; i++) pooled[i] += Number(tokenVec[i] ?? 0)
    }
    return pooled.map(v => v / raw.length)
  }
  return raw.map(Number)
}

async function fetchOpenSourceEmbeddings(env, texts) {
  const unique = [...new Set(texts.filter(Boolean))]
  const vectors = new Map()
  const missing = []
  for (const text of unique) {
    const cached = embeddingCache.get(text)
    if (cached) vectors.set(text, cached)
    else missing.push(text)
  }

  let engine = 'semantic-food-taxonomy'
  if (!missing.length && vectors.size) {
    return { vectors, engine: env?.AI || env?.OPEN_SOURCE_AI_API_KEY ? 'open-source-ai-cached' : 'semantic-food-taxonomy' }
  }
  if (!missing.length) return { vectors, engine }

  const batch = missing.slice(0, 25)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS)

  try {
    if (env?.AI && typeof env.AI.run === 'function') {
      const model = env.OPEN_SOURCE_EMBED_MODEL || BGE_MODEL
      const aiPromise = env.AI.run(model, { text: batch })
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('ai_timeout')), AI_TIMEOUT_MS))
      const res = await Promise.race([aiPromise, timeoutPromise])
      const rows = Array.isArray(res?.data) ? res.data : []
      for (let i = 0; i < batch.length; i++) {
        const vec = normalizeVector(rows[i])
        if (vec) {
          cacheSet(batch[i], vec)
          vectors.set(batch[i], vec)
        }
      }
      if (vectors.size >= 2) engine = 'cloudflare-workers-ai'
    } else if (env?.OPEN_SOURCE_AI_API_KEY) {
      const endpoint = env.OPEN_SOURCE_AI_URL || HF_DEFAULT_URL
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.OPEN_SOURCE_AI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ inputs: batch, options: { wait_for_model: false } }),
        signal: controller.signal,
      })
      if (response.ok) {
        const data = await response.json().catch(() => null)
        if (Array.isArray(data)) {
          const rows = batch.length === 1 && typeof data[0] === 'number' ? [data] : data
          for (let i = 0; i < batch.length; i++) {
            const vec = normalizeVector(rows[i])
            if (vec) {
              cacheSet(batch[i], vec)
              vectors.set(batch[i], vec)
            }
          }
          if (vectors.size >= 2) engine = 'open-source-ai-api'
        }
      }
    }
  } catch {
    // Silent zero-credit fallback to deterministic food concept ontology engine
  } finally {
    clearTimeout(timer)
  }

  return { vectors, engine }
}

const baseSelect = `
  SELECT b.id, b.shop_id AS shopId, p.name, p.brand, p.category, p.art, s.name AS shop, s.locality, s.longitude, s.latitude, b.image_key AS imageKey,
    b.price_paise AS pricePaise, b.original_paise AS originalPaise, b.stock, b.description, b.notes, a.address_json AS addressJson,
    CASE WHEN b.show_contact=1 THEN a.phone END AS shopPhone,
    b.listing_kind AS listingKind, b.dietary_tags AS dietaryTags, b.date_type AS dateType, b.date_at AS dateAt, b.pickup_from AS pickupFrom, b.pickup_until AS pickupUntil, b.created_at AS createdAt,
    b.happy_hour_enabled AS happyHourEnabled, b.happy_hour_extra_pct AS happyHourExtraPct,
    b.happy_hour_lead_mins AS happyHourLeadMins,
    b.happy_hour_original_paise AS happyHourOriginalPaise, b.happy_hour_triggered_at AS happyHourTriggeredAt,
    (SELECT count(*) FROM order_ratings r WHERE r.shop_id=s.id) AS ratingTotal,
    (SELECT coalesce(sum(CASE WHEN r.thumb='up' THEN 1 ELSE 0 END), 0) FROM order_ratings r WHERE r.shop_id=s.id) AS ratingUp
`

export async function recommendRelatedDeals(db, env, batchId, now = Date.now()) {
  const targetRow = await db.prepare(`
    ${baseSelect}, 0 AS distance
    FROM batches b
    JOIN shops s ON s.id=b.shop_id
    JOIN products p ON p.id=b.product_id
    LEFT JOIN merchant_applications a ON a.id=(SELECT id FROM merchant_applications WHERE shop_id=s.id ORDER BY created_at, id LIMIT 1)
    WHERE b.id=? AND s.verified=1 AND b.suspended=0 AND b.moderation_status='approved'
  `).bind(batchId).first()
  if (!targetRow) return null

  const target = hydrateDeal(targetRow)
  const hasOrigin = Number.isFinite(target.latitude) && Number.isFinite(target.longitude) && (target.latitude !== 0 || target.longitude !== 0)
  const distExpr = hasOrigin
    ? `CASE WHEN s.latitude=0 AND s.longitude=0 THEN 0 ELSE round(12742 * asin(min(1,sqrt(pow(sin(radians(s.latitude-?)/2),2)
        + cos(radians(s.latitude))*cos(radians(?))*pow(sin(radians(s.longitude-?)/2),2)))),3) END`
    : '0'

  const storePromise = db.prepare(`
    ${baseSelect}, 0 AS distance
    FROM batches b
    JOIN shops s ON s.id=b.shop_id
    JOIN products p ON p.id=b.product_id
    LEFT JOIN merchant_applications a ON a.id=(SELECT id FROM merchant_applications WHERE shop_id=s.id ORDER BY created_at, id LIMIT 1)
    WHERE s.id=? AND b.id<>? AND s.verified=1 AND b.suspended=0 AND b.moderation_status='approved' AND b.stock>0 AND b.pickup_until>?
    ORDER BY b.created_at DESC, b.id LIMIT 10
  `).bind(target.shopId, target.id, now).all()

  const candidateValues = hasOrigin
    ? [target.latitude, target.latitude, target.longitude, target.id, now]
    : [target.id, now]
  const candidatesPromise = db.prepare(`
    ${baseSelect}, ${distExpr} AS distance
    FROM batches b
    JOIN shops s ON s.id=b.shop_id
    JOIN products p ON p.id=b.product_id
    LEFT JOIN merchant_applications a ON a.id=(SELECT id FROM merchant_applications WHERE shop_id=s.id ORDER BY created_at, id LIMIT 1)
    WHERE b.id<>? AND s.verified=1 AND b.suspended=0 AND b.moderation_status='approved' AND b.stock>0 AND b.pickup_until>?
    ORDER BY distance ASC, b.created_at DESC LIMIT 100
  `).bind(...candidateValues).all()

  const [{ results: storeRows }, { results: candidateRows }] = await Promise.all([storePromise, candidatesPromise])
  const moreFromStore = storeRows.map(hydrateDeal)
  const candidates = candidateRows.map(hydrateDeal)

  const targetText = itemSemanticText(target)
  const candidateTexts = candidates.slice(0, 24).map(itemSemanticText)
  const { vectors, engine } = await fetchOpenSourceEmbeddings(env, [targetText, ...candidateTexts])

  /** @type {Record<string, number> | undefined} */
  let aiScores
  const targetVec = vectors.get(targetText)
  if (targetVec) {
    aiScores = {}
    for (const c of candidates) {
      const cv = vectors.get(itemSemanticText(c))
      if (cv) aiScores[c.id] = cosineSimilarity(targetVec, cv)
    }
  }

  const similarItems = rankSimilarDeals(target, candidates, { aiScores, limit: 10 })
  return { moreFromStore, similarItems, engine }
}
