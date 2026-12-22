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

export const allergenOptions = [
  { id: 'contains_egg', label: 'Contains Egg', kind: 'allergen' },
  { id: 'contains_nuts', label: 'Contains Nuts', kind: 'allergen' },
  { id: 'dairy', label: 'Dairy', kind: 'allergen' },
  { id: 'gluten', label: 'Gluten', kind: 'allergen' },
]

export const allDietaryOptions = [...dietaryOptions, ...allergenOptions]
export const allDietaryIds = allDietaryOptions.map(option => option.id)
export const dietaryLabels = Object.fromEntries(allDietaryOptions.map(option => [option.id, option.label]))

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

export { indiaDistrictsByState } from './india-districts.mjs'
