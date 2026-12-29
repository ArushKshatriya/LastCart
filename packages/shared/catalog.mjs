import { indiaDistrictsByState } from './india-districts.mjs'

export const localities = ['Thane West', 'Mumbai', 'Navi Mumbai']
export const categories = ['All', 'Bakery', 'Produce', 'Dairy', 'Pantry', 'Other']
export const TERMS_VERSION = '2026-12-09'

export const dietaryOptions = [
  { id: 'pure_veg', label: 'Pure Veg', kind: 'diet' },
  { id: 'non_veg', label: 'Non-Veg', kind: 'diet' },
  { id: 'vegan', label: 'Vegan', kind: 'diet' },
  { id: 'jain', label: 'Jain', kind: 'diet' },
  { id: 'eggless', label: 'Eggless', kind: 'diet' },
]

export const dietaryIds = dietaryOptions.map(option => option.id)

export const allergenOptions = [
  { id: 'contains_egg', label: 'Contains Egg', kind: 'allergen' },
  { id: 'contains_nuts', label: 'Contains Nuts', kind: 'allergen' },
  { id: 'dairy', label: 'Dairy', kind: 'allergen' },
  { id: 'gluten', label: 'Gluten', kind: 'allergen' },
]

export const allDietaryOptions = [...dietaryOptions, ...allergenOptions]
export const allDietaryIds = allDietaryOptions.map(option => option.id)
export const dietaryLabels = Object.fromEntries(allDietaryOptions.map(option => [option.id, option.label]))

export function hasRequiredDietaryTag(tags) {
  return Array.isArray(tags) && tags.some(tag => dietaryIds.includes(tag))
}

export const ratingTags = [
  { id: 'good_value', label: 'Good value' },
  { id: 'fresh', label: 'Fresh' },
  { id: 'ready_on_time', label: 'Ready on time' },
  { id: 'wrong_item', label: 'Wrong item' },
]
export const ratingTagIds = ratingTags.map(tag => tag.id)
export const ratingTagLabels = Object.fromEntries(ratingTags.map(tag => [tag.id, tag.label]))

export function hasDietaryConflict(tags) {
  const set = new Set(tags)
  if (set.has('pure_veg') && set.has('non_veg')) return true
  if (set.has('eggless') && set.has('contains_egg')) return true
  if (set.has('vegan') && (set.has('non_veg') || set.has('contains_egg') || set.has('dairy'))) return true
  if (set.has('jain') && set.has('non_veg')) return true
  return false
}

export function savingsPercent(deal) {
  if (!deal?.originalPaise || deal.originalPaise <= 0 || deal.pricePaise >= deal.originalPaise) return 0
  return Math.floor(100 * (deal.originalPaise - deal.pricePaise) / deal.originalPaise)
}

export function findDeals(deals, { locality, category, query = '', maxDistance = Infinity, minDiscount = 0, sort = 'nearby', dietary = [] }) {
  const terms = query.toLowerCase().trim().split(/\s+/)
  return deals.filter(deal => {
    const searchable = [deal.name, deal.brand, deal.shop, deal.category, deal.locality].join(' ').toLowerCase()
    const dealDietary = deal.dietary ?? []
    return deal.locality === locality && (category === 'All' || deal.category === category)
      && deal.distance <= maxDistance && savingsPercent(deal) >= minDiscount
      && (!dietary.length || dietary.every(tag => dealDietary.includes(tag)))
      && terms.every(term => searchable.includes(term))
  }).sort((a, b) => {
    if (sort === 'price') return a.pricePaise - b.pricePaise
    if (sort === 'discount') return savingsPercent(b) - savingsPercent(a)
    if (sort === 'ending_soon') return (a.pickupUntil ?? Infinity) - (b.pickupUntil ?? Infinity)
    if (sort === 'newest') return (b.createdAt ?? 0) - (a.createdAt ?? 0)
    return a.distance - b.distance
  })
}

export function cartTotals(lines) {
  return lines.reduce((totals, { deal, quantity }) => ({
    subtotal: totals.subtotal + deal.pricePaise * quantity,
    savings: totals.savings + (deal.originalPaise - deal.pricePaise) * quantity,
  }), { subtotal: 0, savings: 0 })
}

export function changeQuantity(cart, deal, delta) {
  const next = { ...cart }
  const quantity = Math.max(0, Math.min(deal.stock, (cart[deal.id] ?? 0) + delta))
  if (quantity === 0) delete next[deal.id]
  else next[deal.id] = quantity
  return next
}

export const indiaStatesAndTerritories = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar',
  'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi',
  'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand',
  'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra',
  'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab',
  'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh',
  'Uttarakhand', 'West Bengal',
]

export { indiaDistrictsByState }

/** @param {string | null | undefined} raw */
export function formatShopAddress(raw) {
  if (!raw) return null
  try {
    const { shopNumber, street, area, city, state, pin } = JSON.parse(raw)
    return [shopNumber, street, area, city, state, pin].filter(Boolean).join(', ') || null
  } catch {
    return null
  }
}

const clockTimeRe = /^([01]\d|2[0-3]):[0-5]\d$/

/** @param {string | null | undefined} raw */
export function parseShopTimings(raw) {
  if (!raw) return { openTime: null, closeTime: null }
  try {
    const parsed = JSON.parse(raw)
    const openTime = typeof parsed?.openTime === 'string' && clockTimeRe.test(parsed.openTime) ? parsed.openTime : null
    const closeTime = typeof parsed?.closeTime === 'string' && clockTimeRe.test(parsed.closeTime) ? parsed.closeTime : null
    return openTime && closeTime ? { openTime, closeTime } : { openTime: null, closeTime: null }
  } catch {
    return { openTime: null, closeTime: null }
  }
}

/** @param {string | null | undefined} openTime @param {string | null | undefined} closeTime @param {number} [now] */
export function shopOpenState(openTime, closeTime, now = Date.now()) {
  if (!openTime || !closeTime || !clockTimeRe.test(openTime) || !clockTimeRe.test(closeTime)) return null
  const [oh, om] = openTime.split(':').map(Number)
  const [ch, cm] = closeTime.split(':').map(Number)
  const openMins = oh * 60 + om
  const closeMins = ch * 60 + cm
  const istMins = Math.floor((((now + 19_800_000) % 86_400_000) + 86_400_000) % 86_400_000 / 60_000)
  let isOpen = false
  if (openMins === closeMins) isOpen = true
  else if (closeMins > openMins) isOpen = istMins >= openMins && istMins < closeMins
  else isOpen = istMins >= openMins || istMins < closeMins
  return { isOpen, openTime, closeTime }
}

/** @param {number | null | undefined} latitude @param {number | null | undefined} longitude */
export function inIndiaBounds(latitude, longitude) {
  return typeof latitude === 'number' && typeof longitude === 'number'
    && Number.isFinite(latitude) && Number.isFinite(longitude)
    && latitude >= 6 && latitude <= 38 && longitude >= 68 && longitude <= 98
}

/** @param {string} pin @param {any} postalRes @param {any[]} [photonFeatures] @param {any[]} [nominatimResults] */
export function parseIndiaPinResponse(pin, postalRes, photonFeatures = [], nominatimResults = []) {
  const norm = value => String(value ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const matchCatalogValue = (raw, options) => {
    const target = norm(raw)
    if (!target) return null
    return options.find(opt => norm(opt) === target)
      ?? options.find(opt => norm(opt).includes(target) || target.includes(norm(opt)))
      ?? null
  }
  const entry = Array.isArray(postalRes) ? postalRes[0] : null
  const offices = entry?.Status === 'Success' && Array.isArray(entry.PostOffice) ? entry.PostOffice : []
  const cleanOfficeName = name => String(name ?? '').trim().replace(/\s+(?:S\.?O\.?|B\.?O\.?|H\.?O\.?)$/i, '').trim()
  const areas = [...new Set(offices.map(o => cleanOfficeName(o?.Name)).filter(Boolean))]
  const rawState = offices[0]?.State || ''
  const rawDistrict = offices[0]?.District || ''
  const rawCity = offices[0]?.Block && offices[0].Block !== 'NA' ? offices[0].Block : (rawDistrict || offices[0]?.Division || '')
  const normRawState = norm(rawState)

  const stateMatches = candidateState => {
    const normCand = norm(candidateState)
    if (!normRawState || !normCand) return true
    return normCand === normRawState || normCand.includes(normRawState) || normRawState.includes(normCand)
  }

  let bestPhoton = null
  let bestScore = -1
  for (const feature of photonFeatures ?? []) {
    const props = feature?.properties ?? {}
    if (!['in', 'ind'].includes(String(props.countrycode).toLowerCase())) continue
    const [longitude, latitude] = feature?.geometry?.coordinates ?? []
    if (!inIndiaBounds(latitude, longitude)) continue
    if (!stateMatches(props.state)) continue
    const featPin = String(props.postcode || (props.osm_value === 'postcode' ? props.name : '') || '').replace(/\s/g, '')
    const isPostcodeCentroid = props.osm_value === 'postcode' || String(props.name ?? '').trim() === pin
    let score = 1
    if (featPin === pin) score += 10
    if (isPostcodeCentroid) score += 20
    if (score > bestScore) {
      bestScore = score
      bestPhoton = { latitude, longitude, photonCity: props.city || props.county || '', photonState: props.state || '' }
    }
  }

  let nomPoint = null
  if (Array.isArray(nominatimResults)) {
    for (const item of nominatimResults) {
      const latitude = Number(item?.lat)
      const longitude = Number(item?.lon)
      if (!inIndiaBounds(latitude, longitude)) continue
      const addr = item?.address ?? {}
      if (!stateMatches(addr.state)) continue
      nomPoint = {
        latitude,
        longitude,
        photonCity: addr.city || addr.town || addr.state_district || addr.county || '',
        photonState: addr.state || '',
      }
      break
    }
  }

  const point = bestScore >= 21 ? bestPhoton : (nomPoint ?? bestPhoton)

  const state = matchCatalogValue(rawState || point?.photonState, indiaStatesAndTerritories)
  const districts = state ? indiaDistrictsByState[state] ?? [] : []
  const district = state ? (matchCatalogValue(rawDistrict || point?.photonCity, districts) ?? null) : null
  const city = String(rawCity || point?.photonCity || areas[0] || '').trim() || null
  if (!areas.length && !state && !city && !point) return null
  return {
    pin,
    areas,
    city,
    district,
    state,
    latitude: point?.latitude ?? null,
    longitude: point?.longitude ?? null,
  }
}

const FOOD_CONCEPTS = {
  fruits: [
    'lychee', 'litchi', 'lichi', 'mango', 'aam', 'alphonso', 'kesar mango', 'strawberry', 'strawberries',
    'blueberry', 'blueberries', 'raspberry', 'berry', 'berries', 'apple', 'apples', 'seb', 'fuji', 'shimla',
    'banana', 'bananas', 'kela', 'plantain', 'orange', 'oranges', 'citrus', 'mandarin', 'kinnow', 'santra',
    'mosambi', 'lemon', 'lime', 'watermelon', 'melon', 'muskmelon', 'tarbooz', 'kharbooz', 'pineapple',
    'ananas', 'guava', 'amrud', 'pomegranate', 'anar', 'papaya', 'chikoo', 'sapota', 'pear', 'nashpati',
    'peach', 'plum', 'kiwi', 'cherry', 'cherries', 'fig', 'anjeer', 'jackfruit', 'kathal', 'jamun',
    'custard apple', 'sitaphal', 'dragonfruit', 'avocado', 'coconut', 'nariyal', 'grape', 'grapes', 'angoor',
    'fruit', 'fruits', 'phala',
  ],
  vegetables: [
    'spinach', 'palak', 'kale', 'lettuce', 'methi', 'fenugreek', 'coriander', 'dhania', 'mint', 'pudina',
    'tomato', 'tomatoes', 'tamatar', 'potato', 'potatoes', 'aloo', 'onion', 'onions', 'pyaz', 'carrot',
    'carrots', 'gajar', 'capsicum', 'bell pepper', 'chili', 'mirch', 'okra', 'bhindi', 'brinjal', 'baingan',
    'eggplant', 'broccoli', 'cauliflower', 'gobi', 'cabbage', 'peas', 'matar', 'corn', 'beans', 'radish',
    'mooli', 'beet', 'beetroot', 'garlic', 'lehsun', 'ginger', 'adrak', 'mushroom', 'pumpkin', 'kaddu',
    'lauki', 'gourd', 'cucumber', 'kheera', 'sabzi', 'veggie', 'veggies', 'vegetable', 'vegetables', 'greens', 'salad',
  ],
  breads: [
    'bread', 'breads', 'loaf', 'loaves', 'sourdough', 'baguette', 'focaccia', 'bun', 'buns', 'pav',
    'toast', 'rusk', 'bagel', 'pita', 'roti', 'naan', 'paratha', 'kulcha', 'brioche', 'multigrain',
  ],
  bakery_sweets: [
    'croissant', 'croissants', 'puff', 'patty', 'pastry', 'pastries', 'cake', 'cakes', 'cupcake', 'muffin',
    'muffins', 'brownie', 'brownies', 'donut', 'doughnut', 'tart', 'pie', 'cheesecake', 'pudding', 'tiramisu',
    'cookie', 'cookies', 'biscuit', 'biscuits', 'macaron', 'wafer', 'mithai', 'gulab jamun', 'laddu',
    'ladoo', 'barfi', 'rasmalai', 'jalebi', 'halwa', 'chocolate', 'truffle', 'ice cream', 'kulfi', 'dessert', 'sweet', 'sweets',
  ],
  dairy: [
    'milk', 'doodh', 'curd', 'dahi', 'yogurt', 'yoghurt', 'lassi', 'chaas', 'buttermilk', 'paneer', 'tofu',
    'cheese', 'mozzarella', 'cheddar', 'butter', 'ghee', 'cream', 'malai', 'khoya', 'mawa', 'egg', 'eggs', 'dairy',
  ],
  beverages: [
    'juice', 'smoothie', 'shake', 'milkshake', 'coffee', 'espresso', 'latte', 'cappuccino', 'tea', 'chai',
    'soda', 'cola', 'kombucha', 'drink', 'drinks', 'beverage', 'lemonade', 'nimbu pani',
  ],
  grains_pantry: [
    'pasta', 'penne', 'spaghetti', 'macaroni', 'noodle', 'noodles', 'maggi', 'ramen', 'rice', 'chawal',
    'basmati', 'poha', 'oats', 'muesli', 'cereal', 'dal', 'lentil', 'lentils', 'rajma', 'chana', 'flour',
    'atta', 'maida', 'besan', 'oil', 'sugar', 'salt', 'spice', 'spices', 'masala', 'honey', 'jam', 'sauce',
    'ketchup', 'pickle', 'achar', 'almond', 'almonds', 'cashew', 'walnut', 'dates', 'nuts', 'raisin',
  ],
  snacks_meals: [
    'samosa', 'kachori', 'vada', 'dosa', 'idli', 'upma', 'sandwich', 'burger', 'pizza', 'roll', 'wrap',
    'thali', 'meal', 'biryani', 'pulao', 'momos', 'chaat', 'bhel', 'namkeen', 'chips', 'snack', 'snacks',
  ],
}

const ADJACENT_CONCEPTS = {
  fruits: { vegetables: 0.12 },
  vegetables: { fruits: 0.12 },
  breads: { bakery_sweets: 0.35, snacks_meals: 0.2 },
  bakery_sweets: { breads: 0.35, beverages: 0.12 },
  dairy: { beverages: 0.15 },
  beverages: { dairy: 0.15, bakery_sweets: 0.12 },
  grains_pantry: { snacks_meals: 0.15 },
  snacks_meals: { breads: 0.2, grains_pantry: 0.15 },
}

const CONCEPT_KEYWORDS = Object.entries(FOOD_CONCEPTS).map(([group, terms]) => ({
  group,
  regex: new RegExp(`\\b(${terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i'),
}))

function tokenizeFood(text) {
  return String(text ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

function charTrigrams(text) {
  const s = `  ${String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').trim()}  `
  const set = new Set()
  for (let i = 0; i <= s.length - 3; i++) set.add(s.slice(i, i + 3))
  return set
}

function setJaccard(a, b) {
  if (!a.size || !b.size) return 0
  let hit = 0
  for (const item of a) if (b.has(item)) hit++
  const union = a.size + b.size - hit
  return union ? hit / union : 0
}

/** @param {{ name?: string, description?: string, category?: string, listingKind?: string }} deal */
export function extractFoodConcepts(deal) {
  const name = String(deal?.name ?? '')
  const desc = String(deal?.description ?? '')
  const category = String(deal?.category ?? '')
  const primary = new Set()
  for (const { group, regex } of CONCEPT_KEYWORDS) {
    if (regex.test(name)) primary.add(group)
  }
  const secondary = new Set(primary)
  if (!secondary.size) {
    for (const { group, regex } of CONCEPT_KEYWORDS) {
      if (regex.test(desc)) secondary.add(group)
    }
  }
  if (!secondary.size) {
    if (category === 'Produce') {
      secondary.add('fruits')
      secondary.add('vegetables')
    } else if (category === 'Dairy') secondary.add('dairy')
    else if (category === 'Pantry') secondary.add('grains_pantry')
    else if (category === 'Bakery') {
      secondary.add('breads')
      secondary.add('bakery_sweets')
    }
  }
  return { primary, effective: secondary }
}

/**
 * Rank candidate deals by semantic similarity to `target` using culinary concept affinity,
 * name/token overlap, optional open-source AI cosine similarities, and store diversity.
 * @param {any} target
 * @param {any[]} candidates
 * @param {{ aiScores?: Record<string, number>, limit?: number }} [options]
 */
export function rankSimilarDeals(target, candidates, { aiScores = undefined, limit = 8 } = {}) {
  if (!target || !Array.isArray(candidates) || !candidates.length) return []
  const tConcepts = extractFoodConcepts(target)
  const tTokens = new Set(tokenizeFood(target.name).filter(w => w.length >= 2))
  const tTrigrams = charTrigrams(target.name)
  const tKind = target.listingKind || 'item'
  const scored = []

  for (const candidate of candidates) {
    if (!candidate || candidate.id === target.id) continue
    const cConcepts = extractFoodConcepts(candidate)
    const cTokens = new Set(tokenizeFood(candidate.name).filter(w => w.length >= 2))
    const cTrigrams = charTrigrams(candidate.name)

    let conceptSim = 0
    for (const g of tConcepts.effective) {
      if (cConcepts.effective.has(g)) {
        conceptSim = Math.max(conceptSim, tConcepts.primary.has(g) && cConcepts.primary.has(g) ? 1 : 0.72)
      } else {
        const adj = ADJACENT_CONCEPTS[g]
        if (adj) {
          for (const cg of cConcepts.effective) {
            if (adj[cg]) conceptSim = Math.max(conceptSim, adj[cg])
          }
        }
      }
    }

    const surpriseBonus = tKind === 'surprise_bag' && candidate.listingKind === 'surprise_bag' ? 0.85 : 0
    const effectiveConcept = Math.max(conceptSim, surpriseBonus)

    const tokenSim = setJaccard(tTokens, cTokens)
    const triSim = setJaccard(tTrigrams, cTrigrams)
    const sameCategory = target.category && target.category !== 'Other' && target.category === candidate.category ? 0.25 : 0
    const lexicalScore = Math.min(1, tokenSim * 0.7 + triSim * 0.4 + sameCategory)

    const rawAi = aiScores && typeof aiScores[candidate.id] === 'number' ? aiScores[candidate.id] : null
    // Normalize cosine [-1, 1] into useful [0, 1] range for text embeddings (BGE typically ~0.45..0.95)
    const aiNorm = rawAi == null ? null : Math.max(0, Math.min(1, (rawAi - 0.35) / 0.55))

    const hasKnownTargetGroup = tConcepts.primary.size > 0 || tKind === 'surprise_bag'
    if (hasKnownTargetGroup && effectiveConcept === 0 && (aiNorm == null || aiNorm < 0.78)) {
      continue
    }

    const baseScore = aiNorm != null
      ? 0.52 * effectiveConcept + 0.33 * aiNorm + 0.15 * lexicalScore
      : 0.75 * effectiveConcept + 0.25 * lexicalScore

    if (baseScore < 0.18) continue

    const crossShopBonus = target.shopId && candidate.shopId && target.shopId !== candidate.shopId ? 0.03 : 0
    scored.push({
      deal: candidate,
      score: baseScore + crossShopBonus,
      distance: Number.isFinite(candidate.distance) ? candidate.distance : 9999,
    })
  }

  scored.sort((a, b) => (b.score - a.score) || (a.distance - b.distance))
  return scored.slice(0, limit).map(entry => entry.deal)
}

export function passwordRuleStatus(raw) {
  const value = typeof raw === 'string' ? raw : ''
  return {
    minLength: value.length >= 8 && value.length <= 128,
    upper: /[A-Z]/.test(value),
    lower: /[a-z]/.test(value),
    special: /[^A-Za-z0-9\s]/.test(value),
  }
}

export function isStrongPassword(raw) {
  const s = passwordRuleStatus(raw)
  return s.minLength && s.upper && s.lower && s.special
}
