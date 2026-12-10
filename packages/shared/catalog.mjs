export const localities = ['Thane West', 'Mumbai', 'Navi Mumbai']
export const categories = ['All', 'Bakery', 'Produce', 'Dairy', 'Pantry']

export function savingsPercent(deal) {
  return Math.ceil(100 * (deal.originalPaise - deal.pricePaise) / deal.originalPaise)
}

export function findDeals(deals, { locality, category, query = '', maxDistance = Infinity, minDiscount = 0, sort = 'nearby' }) {
  const terms = query.toLowerCase().trim().split(/\s+/)
  return deals.filter(deal => {
    const searchable = [deal.name, deal.brand, deal.shop, deal.category, deal.locality].join(' ').toLowerCase()
    return deal.locality === locality && (category === 'All' || deal.category === category)
      && deal.distance <= maxDistance && savingsPercent(deal) >= minDiscount
      && terms.every(term => searchable.includes(term))
  }).sort((a, b) => {
    if (sort === 'price') return a.pricePaise - b.pricePaise
    if (sort === 'discount') return savingsPercent(b) - savingsPercent(a)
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
