import { categories, dietaryOptions } from '@lastcart/shared'

const istOffsetMs = 19_800_000
const validCategories = new Set(categories.filter(c => c !== 'All'))
const validDietary = new Set(dietaryOptions.map(d => d.id))

function normalizeDigits(raw) {
  return String(raw ?? '')
    .replace(/[०-९]/g, ch => String(ch.charCodeAt(0) - 0x0966))
    .replace(/[₹]/g, ' rs ')
}

function istParts(utcMs) {
  const d = new Date(utcMs + istOffsetMs)
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }
}

function istDateString(utcMs) {
  const { year, month, day } = istParts(utcMs)
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function buildValidIsoDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const d = new Date(Date.UTC(year, month - 1, day))
  if (d.getUTCFullYear() !== year || d.getUTCMonth() + 1 !== month || d.getUTCDate() !== day) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

const monthMap = new Map([
  ['jan', 1], ['january', 1], ['जनवरी', 1], ['जानेवारी', 1],
  ['feb', 2], ['february', 2], ['फरवरी', 2], ['फेब्रुवारी', 2],
  ['mar', 3], ['march', 3], ['मार्च', 3],
  ['apr', 4], ['april', 4], ['अप्रैल', 4], ['एप्रिल', 4],
  ['may', 5], ['मई', 5], ['मे', 5],
  ['jun', 6], ['june', 6], ['जून', 6],
  ['jul', 7], ['july', 7], ['जुलाई', 7], ['जुलै', 7],
  ['aug', 8], ['august', 8], ['अगस्त', 8], ['ऑगस्ट', 8],
  ['sep', 9], ['sept', 9], ['september', 9], ['सितंबर', 9], ['सप्टेंबर', 9],
  ['oct', 10], ['october', 10], ['अक्टूबर', 10], ['ऑक्टोबर', 10],
  ['nov', 11], ['november', 11], ['नवंबर', 11], ['नोव्हेंबर', 11],
  ['dec', 12], ['december', 12], ['दिसंबर', 12], ['डिसेंबर', 12],
])

const monthTokenPattern = [...monthMap.keys()].sort((a, b) => b.length - a.length).join('|')
const dayMonthRx = new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?(${monthTokenPattern})(?:\\s*[,\\-]?\\s*(\\d{4}))?`, 'i')
const monthDayRx = new RegExp(`(${monthTokenPattern})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*[,\\-]?\\s*(\\d{4}))?`, 'i')

function resolveFutureIsoDate(yearInput, month, day, todayIso, curYear) {
  if (yearInput) {
    const iso = buildValidIsoDate(yearInput, month, day)
    return iso && iso >= todayIso ? iso : null
  }
  const thisYearIso = buildValidIsoDate(curYear, month, day)
  if (thisYearIso && thisYearIso >= todayIso) return thisYearIso
  const nextYearIso = buildValidIsoDate(curYear + 1, month, day)
  return nextYearIso && nextYearIso >= todayIso ? nextYearIso : null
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
  const todayIso = istDateString(now)
  const { year: curYear, month: curMonth } = istParts(now)

  const isoMatch = text.match(/\b(20\d{2})-(0?[1-9]|1[0-2])-(0?[1-9]|[12]\d|3[01])\b/)
  if (isoMatch) {
    const iso = buildValidIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]))
    if (iso && iso >= todayIso) return { dateAt: iso, explicit: true }
  }

  const dmMatch = text.match(dayMonthRx)
  if (dmMatch) {
    const month = monthMap.get(dmMatch[2].toLowerCase())
    const year = dmMatch[3] ? Number(dmMatch[3]) : null
    const iso = month ? resolveFutureIsoDate(year, month, Number(dmMatch[1]), todayIso, curYear) : null
    if (iso) return { dateAt: iso, explicit: true }
  }

  const mdMatch = text.match(monthDayRx)
  if (mdMatch) {
    const month = monthMap.get(mdMatch[1].toLowerCase())
    const year = mdMatch[3] ? Number(mdMatch[3]) : null
    const iso = month ? resolveFutureIsoDate(year, month, Number(mdMatch[2]), todayIso, curYear) : null
    if (iso) return { dateAt: iso, explicit: true }
  }

  const slashMatch = text.match(/\b(0?[1-9]|[12]\d|3[01])\s*[\/-]\s*(0?[1-9]|1[0-2])(?:\s*[\/-]\s*(20\d{2}|\d{2}))?\b/)
  if (slashMatch) {
    const day = Number(slashMatch[1])
    const month = Number(slashMatch[2])
    const yrRaw = slashMatch[3] ? Number(slashMatch[3]) : null
    const year = yrRaw == null ? null : yrRaw < 100 ? 2000 + yrRaw : yrRaw
    const iso = resolveFutureIsoDate(year, month, day, todayIso, curYear)
    if (iso) return { dateAt: iso, explicit: true }
  }

  const bareDay = text.match(/(?:expir(?:ing|es|e)|best\s*before|use\s*by|valid\s*(?:until|till)|एक्सपायर|संपणार|समाप्त)\s*(?:on|by|date)?\s*(?:the\s*)?(\d{1,2})(?:st|nd|rd|th)?(?:\s*(?:तारीख|तारखेला))?(?!\s*(?:days?|दिन|दिवस|%|percent))/i)
    || text.match(/(\d{1,2})\s*(?:तारीख|तारखेला)/i)
  if (bareDay) {
    const day = Number(bareDay[1])
    if (day >= 1 && day <= 31) {
      let iso = buildValidIsoDate(curYear, curMonth, day)
      if (!iso || iso < todayIso) {
        const nextMonth = curMonth === 12 ? 1 : curMonth + 1
        const nextYear = curMonth === 12 ? curYear + 1 : curYear
        iso = buildValidIsoDate(nextYear, nextMonth, day)
      }
      if (iso && iso >= todayIso) return { dateAt: iso, explicit: true }
    }
  }

  if (/(day after tomorrow|parso|परसों|परवा)/i.test(text)) return { dateAt: istDateString(now + 2 * 86_400_000), explicit: true }
  if (/(tomorrow|kal|उद्या|कल(?=\s|$|[,.;!?]))/i.test(text)) return { dateAt: istDateString(now + 86_400_000), explicit: true }
  if (/(today|aaj|आजचं|आजचा|आज(?=\s|$|[,.;!?]))/i.test(text)) return { dateAt: todayIso, explicit: true }
  if (/\bnext\s+week\b/i.test(text)) return { dateAt: istDateString(now + 7 * 86_400_000), explicit: true }
  const inDays = text.match(/(?:in\s+|after\s+)?(\d{1,2})\s*(?:days?|दिन|दिवस|दिवसांत)/i)
  if (inDays) {
    const offset = Math.max(0, Math.min(365, Number(inDays[1])))
    return { dateAt: istDateString(now + offset * 86_400_000), explicit: true }
  }
  return { dateAt: istDateString(now + 86_400_000), explicit: false }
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
    /(?:expir(?:ing|es|e)|best\s*before|use\s*by|valid\s*(?:until|till)|एक्सपायर\s*होंगे|एक्सपायर|संपणार|समाप्त)?\s*(?:on|by|in|date)?\s*(?:the\s*)?\b20\d{2}-(?:0?[1-9]|1[0-2])-(?:0?[1-9]|[12]\d|3[01])\b/gi,
    new RegExp(`(?:expir(?:ing|es|e)|best\\s*before|use\\s*by|valid\\s*(?:until|till)|एक्सपायर\\s*होंगे|एक्सपायर|संपणार|समाप्त)?\\s*(?:on|by|date)?\\s*(?:the\\s*)?\\d{1,2}(?:st|nd|rd|th)?\\s*(?:of\\s+)?(?:${monthTokenPattern})(?:\\s*[,\\-]?\\s*\\d{4})?`, 'gi'),
    new RegExp(`(?:expir(?:ing|es|e)|best\\s*before|use\\s*by|valid\\s*(?:until|till)|एक्सपायर\\s*होंगे|एक्सपायर|संपणार|समाप्त)?\\s*(?:on|by|date)?\\s*(?:${monthTokenPattern})\\s+\\d{1,2}(?:st|nd|rd|th)?(?:\\s*[,\\-]?\\s*\\d{4})?`, 'gi'),
    /(?:expir(?:ing|es|e)|best\s*before|use\s*by|valid\s*(?:until|till)|एक्सपायर|संपणार|समाप्त)?\s*(?:on|by|date)?\s*\b(?:0?[1-9]|[12]\d|3[01])\s*[\/-]\s*(?:0?[1-9]|1[0-2])(?:\s*[\/-]\s*(?:20\d{2}|\d{2}))?\b/gi,
    /(?:expir(?:ing|es|e)|best\s*before|use\s*by|valid\s*(?:until|till)|एक्सपायर|संपणार|समाप्त)\s*(?:on|by|date)?\s*(?:the\s*)?\d{1,2}(?:st|nd|rd|th)?(?:\s*(?:तारीख|तारखेला))?/gi,
    /\d{1,2}\s*(?:तारीख|तारखेला)/gi,
    /(?:expir(?:ing|es|e)|best\s*before|use\s*by|valid\s*(?:until|till)|एक्सपायर\s*होंगे|एक्सपायर|संपणार|समाप्त)?\s*(?:on|by|in|after)?\s*(?:day after tomorrow|next week|tomorrow|today|parso|kal|aaj|उद्या|कल|आजचं|आजचा|आज|परसों|परवा|\d{1,2}\s*(?:days?|दिन|दिवस|दिवसांत))/gi,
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
  const { dateAt, explicit: hasExplicitDate } = extractExpiryDate(normalized, now)

  return {
    transcript: String(rawTranscript ?? '').trim(),
    name: name || (isBag ? 'Evening Surprise Bag' : ''),
    category,
    listingKind,
    stock: stock != null ? String(stock) : '1',
    original: original != null ? String(original) : '',
    price: price != null ? String(price) : '',
    dateAt,
    hasExplicitDate,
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

export function parseVoiceBagItemsTranscript(rawTranscript) {
  const normalized = normalizeDigits(rawTranscript).trim()
  if (!normalized) return []
  const chunks = normalized.split(/\s*(?:,|;|\n|\band\b|और|आणि)\s*/i).map(c => c.trim()).filter(Boolean)
  const items = []
  for (const chunk of chunks) {
    let qty = 1
    const qtyMatch = chunk.match(/(?:qty|quantity|मात्रा)\s*[:=-]?\s*(\d{1,2})/i)
      || chunk.match(/(\d{1,2})\s*(?:x|×|pieces|pcs|packets|packs|units|boxes|loaves|buns|नग|नगांचे|पैकेट|पॅकेट|बॉक्स)/i)
      || chunk.match(/^\s*(\d{1,2})\s+(?!(?:%|percent|rs|inr|mrp)\b)/i)
    if (qtyMatch) {
      const n = Number(qtyMatch[1])
      if (Number.isInteger(n) && n >= 1 && n <= 99) qty = n
    }
    let mrp = ''
    const mrpMatch = chunk.match(/(?:mrp|worth|price|cost|each|unit|rs\.?|inr|एमआरपी|किंमत|कीमत)\s*(?:is|of|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)/i)
      || chunk.match(/(\d+(?:\.\d{1,2})?)\s*(?:rs\.?|inr|rupees|रुपये|रुपए|रुपयांना)\s*$/i)
    if (mrpMatch) {
      const val = Number(mrpMatch[1])
      if (Number.isFinite(val) && val >= 1 && val <= 100000) mrp = String(val)
    }
    let cleaned = chunk
      .replace(/(?:mrp|worth|price|cost|each|unit|rs\.?|inr|एमआरपी|किंमत|कीमत)\s*(?:is|of|rs\.?|inr)?\s*\d+(?:\.\d{1,2})?/gi, ' ')
      .replace(/\d+(?:\.\d{1,2})?\s*(?:rs\.?|inr|rupees|रुपये|रुपए|रुपयांना)/gi, ' ')
      .replace(/(?:qty|quantity|मात्रा)\s*[:=-]?\s*\d{1,2}/gi, ' ')
      .replace(/^\s*\d{1,2}\s*(?:x|×)?\s+/i, ' ')
      .replace(/\b(?:pieces|pcs|packets|packs|units|boxes|each|add|item)\b/gi, ' ')
      .replace(/(?:नग|नगांचे|पैकेट|पॅकेट|बॉक्स|जोड़ो|टाका|जोडा)/gi, ' ')
      .replace(/[,.;:!?/\\|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    const name = titleCase(cleaned)
    if (name.length >= 2) {
      items.push({ name: name.slice(0, 60), qty, ...(mrp ? { mrp } : {}) })
    }
  }
  return items.slice(0, 20)
}

export async function parseVoiceWithWorkersAi(env, { audioBytes = null, audioBase64 = '', transcript = '', mode = 'listing', now = Date.now() }) {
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

  if (mode === 'bag_items') {
    let items = parseVoiceBagItemsTranscript(recognizedText)
    if (env?.AI?.run && (!items.length || items.some(i => !i.mrp))) {
      try {
        const aiRes = await env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
          messages: [{
            role: 'user',
            content: [
              'Extract a JSON array of items going into a Surprise Bag from this speech.',
              'Each element: {"name": string, "qty": int 1..99, "mrp": number optional unit MRP in INR}.',
              `Speech: ${JSON.stringify(recognizedText)}`,
            ].join('\n'),
          }],
          max_tokens: 220,
        })
        const rawReply = String(aiRes?.response ?? '').trim()
        const arrMatch = rawReply.match(/\[[\s\S]*\]/)
        if (arrMatch) {
          const parsedArr = JSON.parse(arrMatch[0])
          if (Array.isArray(parsedArr) && parsedArr.length) {
            const cleanAi = parsedArr
              .map(entry => ({
                name: titleCase(String(entry?.name ?? '')).slice(0, 60),
                qty: Number.isInteger(entry?.qty) && entry.qty >= 1 && entry.qty <= 99 ? entry.qty : 1,
                ...(typeof entry?.mrp === 'number' && entry.mrp >= 1 ? { mrp: String(entry.mrp) } : {}),
              }))
              .filter(entry => entry.name.length >= 2)
            if (cleanAi.length) {
              items = cleanAi.slice(0, 20)
              engine = engine.includes('whisper') ? 'cloudflare-workers-ai-whisper+llm' : 'cloudflare-workers-ai-llm'
            }
          }
        }
      } catch {}
    }
    if (!items.length) return { error: 'voice_parse_failed', status: 400 }
    return { status: 200, engine, transcript: recognizedText, items }
  }

  const parsed = parseVoiceListingTranscript(recognizedText, now)
  if (!parsed) return { error: 'voice_parse_failed', status: 400 }

  if (env?.AI?.run) {
    try {
      const todayIso = istDateString(now)
      const prompt = [
        'Extract JSON only for a food surplus listing from the merchant speech.',
        'Allowed categories: Bakery, Produce, Dairy, Pantry, Other.',
        'Allowed dietary ids: pure_veg, non_veg, vegan, jain, eggless.',
        'Keys: name (string), category (string), listingKind ("item"|"surprise_bag"), stock (int), original (number MRP INR), price (number discounted INR), dateAt ("YYYY-MM-DD" expiry date >= today), dietary (string[]).',
        `Today IST is ${todayIso}.`,
        `Speech: ${JSON.stringify(recognizedText)}`,
      ].join('\n')
      const aiRes = await env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 220,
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
        if (!parsed.hasExplicitDate && typeof llm.dateAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(llm.dateAt.trim()) && llm.dateAt.trim() >= todayIso) {
          parsed.dateAt = llm.dateAt.trim()
        }
        if (Array.isArray(llm.dietary) && parsed.dietary.length === 0) {
          parsed.dietary = llm.dietary.filter(tag => validDietary.has(tag))
        }
        engine = engine.includes('whisper') ? 'cloudflare-workers-ai-whisper+llm' : 'cloudflare-workers-ai-llm'
      }
    } catch {}
  }

  const { hasExplicitDate: _omit, ...publicParsed } = parsed
  return { status: 200, engine, ...publicParsed }
}
