import { localities } from '@lastcart/shared'

const products = [
  ['Sourdough loaf', 'The Bakehouse', 'Bakery', 48, 120, 0.4, 6, 'bread', 'Best before', 1],
  ['Strawberry box', 'Fresh Market', 'Produce', 75, 150, 0.7, 8, 'fruit', 'Use by', 2],
  ['Fresh dairy milk', 'Daily Basket', 'Dairy', 25, 40, 0.3, 12, 'milk', 'Use by', 2],
  ['Baby spinach', 'Fresh Market', 'Produce', 35, 70, 0.7, 5, 'leaf', 'Use by', 1],
  ['Penne pasta', 'Daily Basket', 'Pantry', 55, 110, 0.3, 9, 'pasta', 'Best before', 14],
  ['Butter croissant', 'The Bakehouse', 'Bakery', 36, 90, 0.4, 4, 'croissant', 'Best before', 1],
]

export const deals = localities.flatMap((locality, cityIndex) => products.map(
  ([name, shop, category, price, original, distance, stock, art, dateType, days], index) => ({
    id: `demo-${cityIndex}-${index}`, name, shop, brand: shop, category, locality,
    distance: distance + cityIndex * 0.2, pricePaise: price * 100, originalPaise: original * 100,
    stock, art, dateType, days,
  }),
))

export const money = paise => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
export function dateLabel(deal) {
  const date = new Date(deal.dateAt ?? Date.now() + deal.days * 86_400_000)
  return `${deal.dateType} ${date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}`
}
