import { localities } from '@lastcart/shared'
import { intlLocale, tDateType } from './i18n'

/** @type {Array<[string, string, string, number, number, number, number, string, string, number, string, string[]]>} */
const products = [
  ['Sourdough loaf', 'The Bakehouse', 'Bakery', 48, 120, 0.4, 6, 'bread', 'Best before', 1, 'item', ['pure_veg', 'eggless', 'vegan', 'gluten']],
  ['Evening Surprise Bag', 'The Bakehouse', 'Bakery', 99, 300, 0.4, 4, 'bag', 'Best before', 1, 'surprise_bag', ['pure_veg', 'gluten']],
  ['Strawberry box', 'Fresh Market', 'Produce', 75, 150, 0.7, 8, 'fruit', 'Use by', 2, 'item', ['pure_veg', 'vegan', 'jain', 'eggless']],
  ['Fresh dairy milk', 'Daily Basket', 'Dairy', 25, 40, 0.3, 12, 'milk', 'Use by', 2, 'item', ['pure_veg', 'jain', 'eggless', 'dairy']],
  ['Baby spinach', 'Fresh Market', 'Produce', 35, 70, 0.7, 5, 'leaf', 'Use by', 1, 'item', ['pure_veg', 'vegan', 'jain', 'eggless']],
  ['Penne pasta', 'Daily Basket', 'Pantry', 55, 110, 0.3, 9, 'pasta', 'Best before', 14, 'item', ['pure_veg', 'vegan', 'eggless', 'gluten']],
  ['Butter croissant', 'The Bakehouse', 'Bakery', 36, 90, 0.4, 4, 'croissant', 'Best before', 1, 'item', ['pure_veg', 'eggless', 'dairy', 'gluten']],
  ['Alphonso mango', 'Fresh Market', 'Produce', 85, 160, 0.7, 6, 'fruit', 'Use by', 2, 'item', ['pure_veg', 'vegan', 'jain', 'eggless']],
]

export const deals = localities.flatMap((locality, cityIndex) => products.map(
  ([name, shop, category, price, original, distance, stock, art, dateType, days, listingKind, dietary], index) => {
    const base = Date.now()
    const open = category === 'Bakery' ? '09:00' : '08:00'
    const close = category === 'Bakery' ? '21:30' : '22:00'
    return {
      id: `demo-${cityIndex}-${index}`, name, shop, brand: shop, category, locality,
      distance: distance + cityIndex * 0.2, pricePaise: price * 100, originalPaise: original * 100,
      stock, art, dateType, days, listingKind, dietary,
      shopOpenTime: open, shopCloseTime: close,
      pickupUntil: base + days * 86_400_000 - 3_600_000,
      createdAt: base - index * 600_000,
    }
  },
))

export const money = paise => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
export function dateLabel(deal, lang = 'en') {
  const date = new Date(deal.dateAt ?? Date.now() + deal.days * 86_400_000)
  let formatted
  try {
    formatted = date.toLocaleDateString(intlLocale(lang), { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })
  } catch {
    formatted = date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })
  }
  return `${tDateType(lang, deal.dateType)} ${formatted}`
}
