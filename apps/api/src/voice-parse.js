import { categories, dietaryOptions } from '@lastcart/shared'

const istOffsetMs = 19_800_000
const validCategories = new Set(categories.filter(c => c !== 'All'))
const validDietary = new Set(dietaryOptions.map(d => d.id))

function normalizeDigits(raw) {
  return String(raw ?? '')
    .replace(/[०-९]/g, ch => String(ch.charCodeAt(0) - 0x0966))
    .replace(/[₹]/g, ' rs ')
}

function istDateString(utcMs) {
  const d = new Date(utcMs + istOffsetMs)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function titleCase(raw) {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim()
  if (!cleaned) return ''
  return cleaned
    .split(' ')
    .map(w => (/^[\x00-\x7F]+$/.test(w) ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(' ')
    .slice(0, 90)
}

function inferCategory(text) {
  if (/(bread|bun|buns|pav|pao|loaf|croissant|cake|muffin|pastry|donut|biscuit|cookie|toast|bagel|roti|naan|paratha|ब्रेड|पाव|बन|केक|बिस्किट|पेस्ट्री)/i.test(text)) {
    return 'Bakery'
  }
  if (/(mango|lychee|litchi|apple|banana|fruit|berry|strawberry|grape|orange|melon|tomato|potato|onion|spinach|palak|carrot|capsicum|veggie|vegetable|sabzi|aam|फल|सब्जी|भाजी|हापूस|आंबे|आंबा|कांदा|टोमॅटो|केळी|सफरचंद)/i.test(text)) {
    return 'Produce'
  }
  if (/(milk|doodh|paneer|cheese|butter|ghee|curd|dahi|yogurt|lassi|dairy|cream|पनीर|दूध|दही|तूप|चीज)/i.test(text)) {
    return 'Dairy'
  }
  if (/(rice|pasta|noodle|dal|lentil|flour|atta|oil|honey|spice|masala|oats|poha|chawal|taandul|तांदूळ|चावल|पीठ|तेल|मसाला)/i.test(text)) {
    return 'Pantry'
  }
  return 'Other'
}

function inferDietary(text) {
  if (/(non[-\s]?veg|chicken|mutton|fish|prawns|meat|मांसाहारी|चिकन|मटण|मासे|अंडा|अंडी)/i.test(text)) {
    return ['non_veg']
  }
  if (/(jain|जैन)/i.test(text)) return ['pure_veg', 'jain']
  if (/(vegan|वीगन|व्हेगन)/i.test(text)) return ['vegan', 'pure_veg']
  if (/(eggless|एगलेस|अंडविरहित|बिना अंडे)/i.test(text)) return ['pure_veg', 'eggless']
  if (/(pure\s*veg|vegetarian|veg\b|शुद्ध शाकाहारी|शाकाहारी)/i.test(text)) return ['pure_veg']
  if (/(pav\s*bhaji|paneer|lychee|litchi|mango|spinach|palak|sourdough|milk|dahi|curd|पनीर|पाव\s*भाजी|दूध|दही|भाजी|हापूस|आंबे|आंबा)/i.test(text)) {
    return ['pure_veg']
  }
  return []
}

function extractExpiryDate(text, now = Date.now()) {
  if (/(day after tomorrow|parso|परसों|परवा)/i.test(text)) return istDateString(now + 2 * 86_400_000)
  if (/(tomorrow|kal|उद्या|कल\b)/i.test(text)) return istDateString(now + 86_400_000)
  if (/(today|aaj|आजचं|आजचा|आज\b)/i.test(text)) return istDateString(now)
  const inDays = text.match(/(?:in\s+)?(\d{1,2})\s*(?:days?|दिन|दिवस|दिवसांत)/i)
  if (inDays) {
    const offset = Math.max(0, Math.min(30, Number(inDays[1])))
    return istDateString(now + offset * 86_400_000)
  }
  return istDateString(now + 86_400_000)
}

export function parseVoiceListingTranscript(rawTranscript, now = Date.now()) {
  const normalized = normalizeDigits(rawTranscript).trim()
  if (!normalized) return null

  let stock = null
  const stockLabeled = normalized.match(/(?:stock|qty|quantity|pieces|pcs|packets|packs|units|नग|नगांचे|स्टॉक|पैकेट|पॅकेट)\s*[:=-]?\s*(\d{1,4})/i)
    || normalized.match(/(\d{1,4})\s*(?:pieces|pcs|packets|packs|units|boxes|loaves|buns|नग|नगांचे|पैकेट|पॅकेट|बॉक्स)/i)
    || normalized.match(/^(\d{1,4})\s+(?!(?:%|percent|rs|inr|mrp)\b)/i)
  if (stockLabeled) {
    const n = Number(stockLabeled[1])
    if (Number.isInteger(n) && n >= 1 && n <= 9999) stock = n
  }

  let original = null
  let price = null

  const mrpMatch = normalized.match(/(?:mrp|original(?:\s*price)?|worth|was|एमआरपी|असली\s*कीमत|मूल\s*किंमत|मूळ\s*किंमत)\s*(?:is|of|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)/i)
  if (mrpMatch) original = Number(mrpMatch[1])

  const sellMatch = normalized.match(/(?:sell\s*(?:for|at)?|selling\s*(?:price|for|at)?|discount(?:ed)?\s*(?:price)?|offer\s*price|give\s*for|for\s+rs\.?|बेचो|बेचें|विका|किंमत|ला\s*विका|में\s*(?:बेचो|बेचें))\s*(?:is|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)/i)
    || normalized.match(/(\d+(?:\.\d{1,2})?)\s*(?:में\s*(?:बेचो|बेचें|बेचना)|ला\s*विका|रुपये\s*में|रुपयांना|(?:में|ला)(?=\s|$|[,.;!?]))/i)
  if (sellMatch) price = Number(sellMatch[1])

  const pctMatch = normalized.match(/(\d{1,2})\s*%\s*(?:off|discount|छूट|सूट)/i)
  if (original && !price && pctMatch) {
    const pct = Math.min(90, Math.max(15, Number(pctMatch[1])))
    price = Math.max(1, Math.round(original * (100 - pct) / 100))
  }

  if (original == null || price == null) {
    const moneyPairs = [...normalized.matchAll(/(?:from\s+|rs\.?\s*)?(\d+(?:\.\d{1,2})?)\s*(?:to|for|से|->|→)\s*(?:rs\.?\s*)?(\d+(?:\.\d{1,2})?)/gi)]
    if (moneyPairs.length) {
      const a = Number(moneyPairs[0][1])
      const b = Number(moneyPairs[0][2])
      if (a > b && b >= 1) {
        original ??= a
        price ??= b
      }
    }
  }

  const stripPatterns = [
    /(?:mrp|original(?:\s*price)?|worth|was|एमआरपी|असली\s*कीमत|मूल\s*किंमत|मूळ\s*किंमत)\s*(?:is|of|rs\.?|inr)?\s*\d+(?:\.\d{1,2})?/gi,
    /(?:sell\s*(?:for|at)?|selling\s*(?:price|for|at)?|discount(?:ed)?\s*(?:price)?|offer\s*price|give\s*for|for\s+rs\.?|बेचो|बेचें|विका|किंमत|ला\s*विका|में\s*(?:बेचो|बेचें))\s*(?:is|rs\.?|inr)?\s*\d+(?:\.\d{1,2})?/gi,
    /\d+(?:\.\d{1,2})?\s*(?:में\s*(?:बेचो|बेचें|बेचना)|ला\s*विका|रुपये\s*में|रुपयांना|rs\.?|inr|rupees|रुपये|रुपए|(?:में|ला)(?=\s|$|[,.;!?]))/gi,
    /(?:expir(?:ing|es|e)|best\s*before|use\s*by|valid\s*until|एक्सपायर\s*होंगे|एक्सपायर|संपणार|समाप्त)?\s*(?:on|by|in)?\s*(?:day after tomorrow|tomorrow|today|parso|kal|aaj|उद्या|कल|आजचं|आजचा|आज|परसों|परवा|\d{1,2}\s*(?:days?|दिन|दिवस|दिवसांत))/gi,
    /\d{1,2}\s*%\s*(?:off|discount|छूट|सूट)/gi,
    /\b(?:pure\s*veg|non[-\s]?veg|vegetarian|vegan|jain|eggless|veg|list|add|please)\b/gi,
    /(?:शुद्ध\s*शाकाहारी|मांसाहारी|शाकाहारी|वीगन|व्हेगन|जैन|एगलेस|अंडविरहित|बिना\s*अंडे|लिस्ट\s*करो|जोड़ो|टाका|जोडा)/gi,
    /(?:stock|qty|quantity|स्टॉक)\s*[:=-]?\s*\d{1,4}/gi,
    /^\s*\d{1,4}\s+/,
  ]
  let nameCandidate = normalized
  for (const rx of stripPatterns) nameCandidate = nameCandidate.replace(rx, ' ')
  nameCandidate = nameCandidate.replace(/[,.;:!?/\\|]+/g, ' ').replace(/\b(?:is|at|for|to|from|in|of|the|rs|inr|होंगे|होगा|है|आहे|आणि|और)\b/gi, ' ')
  const name = titleCase(nameCandidate)

  const isBag = /(surprise\s*bag|सरप्राइज\s*बैग|सरप्राईज\s*बॅग|mystery\s*bag)/i.test(normalized)
  const listingKind = isBag ? 'surprise_bag' : 'item'
  const category = inferCategory(normalized)
  const dietary = inferDietary(normalized)
  const dateAt = extractExpiryDate(normalized, now)

  return {
    transcript: String(rawTranscript ?? '').trim(),
    name: name || (isBag ? 'Evening Surprise Bag' : ''),
    category,
    listingKind,
    stock: stock != null ? String(stock) : '1',
    original: original != null ? String(original) : '',
    price: price != null ? String(price) : '',
    dateAt,
    dietary,
  }
}

function bytesToBase64(bytes) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export async function parseVoiceWithWorkersAi(env, { audioBytes = null, audioBase64 = '', transcript = '', now = Date.now() }) {
  let recognizedText = String(transcript ?? '').trim()
  let engine = 'deterministic-parser'

  const uint8 = audioBytes && audioBytes.byteLength > 0 ? new Uint8Array(audioBytes) : null
  const cleanB64 = String(audioBase64 || '').replace(/^data:[^;]+;base64,/, '').trim()
  const hasAudio = Boolean((uint8 && uint8.byteLength > 0) || cleanB64.length > 0)

  if (hasAudio && env?.AI?.run) {
    const b64 = cleanB64 || (uint8 ? bytesToBase64(uint8) : '')
    const rawArr = uint8 ? Array.from(uint8) : null
    const attempts = [
      ...(b64 ? [['@cf/openai/whisper-large-v3-turbo', { audio: b64 }]] : []),
      ...(rawArr ? [['@cf/openai/whisper-large-v3-turbo', { audio: rawArr }]] : []),
      ...(rawArr ? [['@cf/openai/whisper', { audio: rawArr }]] : []),
      ...(rawArr ? [['@cf/openai/whisper-tiny-en', { audio: rawArr }]] : []),
    ]
    for (const [model, input] of attempts) {
      try {
        const res = await env.AI.run(model, input)
        const text = String(res?.text ?? '').trim()
        if (text) {
          recognizedText = text
          engine = 'cloudflare-workers-ai-whisper'
          break
        }
      } catch (err) {
        console.error(JSON.stringify({ event: 'voice_whisper_error', model, message: err instanceof Error ? err.message : String(err) }))
      }
    }
  }

  if (!recognizedText) {
    return hasAudio
      ? { error: 'voice_whisper_empty', status: 422 }
      : { error: 'voice_transcript_required', status: 400 }
  }

  const parsed = parseVoiceListingTranscript(recognizedText, now)
  if (!parsed) return { error: 'voice_parse_failed', status: 400 }

  if (env?.AI?.run) {
    try {
      const prompt = [
        'Extract JSON only for a food surplus listing from the merchant speech.',
        'Allowed categories: Bakery, Produce, Dairy, Pantry, Other.',
        'Allowed dietary ids: pure_veg, non_veg, vegan, jain, eggless.',
        'Keys: name (string), category (string), listingKind ("item"|"surprise_bag"), stock (int), original (number MRP INR), price (number discounted INR), dietary (string[]).',
        `Today IST is ${istDateString(now)}.`,
        `Speech: ${JSON.stringify(recognizedText)}`,
      ].join('\n')
      const aiRes = await env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 200,
      })
      const rawReply = String(aiRes?.response ?? '').trim()
      const match = rawReply.match(/\{[\s\S]*\}/)
      if (match) {
        const llm = JSON.parse(match[0])
        if (typeof llm.name === 'string' && llm.name.trim().length >= 2 && (!parsed.name || parsed.name.length < 2)) {
          parsed.name = titleCase(llm.name)
        }
        if (validCategories.has(llm.category) && parsed.category === 'Other') parsed.category = llm.category
        if (llm.listingKind === 'surprise_bag') parsed.listingKind = 'surprise_bag'
        if (Number.isInteger(llm.stock) && llm.stock >= 1 && llm.stock <= 9999 && parsed.stock === '1') {
          parsed.stock = String(llm.stock)
        }
        if (typeof llm.original === 'number' && llm.original > 0 && !parsed.original) parsed.original = String(llm.original)
        if (typeof llm.price === 'number' && llm.price > 0 && !parsed.price) parsed.price = String(llm.price)
        if (Array.isArray(llm.dietary) && parsed.dietary.length === 0) {
          parsed.dietary = llm.dietary.filter(tag => validDietary.has(tag))
        }
        engine = engine.includes('whisper') ? 'cloudflare-workers-ai-whisper+llm' : 'cloudflare-workers-ai-llm'
      }
    } catch {}
  }

  return { status: 200, engine, ...parsed }
}
