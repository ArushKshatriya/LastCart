import assert from 'node:assert/strict'
import test from 'node:test'
import { cartTotals, changeQuantity, findDeals, hasDietaryConflict, savingsPercent } from '../packages/shared/catalog.mjs'

const bread = { id: 'bread', name: 'Sourdough loaf', category: 'Bakery', brand: 'Local Oven',
  shop: 'The Bakehouse', locality: 'Thane West', distance: 0.4, pricePaise: 4800, originalPaise: 12000, stock: 2,
  dietary: ['pure_veg', 'eggless', 'gluten'] }
const milk = { ...bread, id: 'milk', name: 'Fresh milk', category: 'Dairy', distance: 0.2, pricePaise: 2500, originalPaise: 4000,
  dietary: ['pure_veg', 'jain', 'dairy'] }
const mumbai = { ...bread, id: 'mumbai', locality: 'Mumbai' }
const filters = { locality: 'Thane West', category: 'All' }

test('savingsPercent floors honestly and guards against zero, negative, and non-discounted prices', () => {
  assert.equal(savingsPercent({ originalPaise: 0, pricePaise: 0 }), 0)
  assert.equal(savingsPercent({ originalPaise: 1000, pricePaise: 1000 }), 0)
  assert.equal(savingsPercent({ originalPaise: 1000, pricePaise: 1200 }), 0)
  assert.equal(savingsPercent({ originalPaise: 2000, pricePaise: 1701 }), 14)
  assert.equal(savingsPercent({ originalPaise: 2000, pricePaise: 1700 }), 15)
  assert.equal(savingsPercent(bread), 60)
})

test('search matches fields, respects locality and composes filters', () => {
  const all = [bread, milk, mumbai]
  assert.deepEqual(findDeals(all, { ...filters, query: '  LOCAL sourdough THANE ', minDiscount: 60 }), [bread])
  assert.deepEqual(findDeals(all, { ...filters, category: 'Bakery', maxDistance: 0.3 }), [])
  assert.deepEqual(findDeals(all, { ...filters, query: 'Bakehouse', sort: 'price' }), [milk, bread])
  assert.deepEqual(findDeals(all, { ...filters, sort: 'discount' }), [bread, milk])
})

test('cart caps demo quantities and removes empty lines without mutating the input', () => {
  const initial = { bread: 1 }
  assert.deepEqual(changeQuantity(initial, bread, 8), { bread: 2 })
  assert.deepEqual(changeQuantity(initial, bread, -1), {})
  assert.deepEqual(initial, { bread: 1 })
  assert.deepEqual(changeQuantity({}, bread, -1), {})
})

test('cart calculates subtotal and savings in integer paise', () => {
  assert.deepEqual(cartTotals([{ deal: bread, quantity: 2 }, { deal: milk, quantity: 1 }]),
    { subtotal: 12100, savings: 15900 })
})

test('dietary filter and conflict checks enforce valid food tags', () => {
  assert.deepEqual(findDeals([bread, milk], { ...filters, dietary: ['pure_veg', 'jain'] }), [milk])
  assert.deepEqual(findDeals([bread, milk], { ...filters, dietary: ['pure_veg'] }), [milk, bread])
  assert.equal(hasDietaryConflict(['pure_veg', 'non_veg']), true)
  assert.equal(hasDietaryConflict(['vegan', 'dairy']), true)
  assert.equal(hasDietaryConflict(['eggless', 'contains_egg']), true)
  assert.equal(hasDietaryConflict(['pure_veg', 'jain', 'contains_nuts']), false)
})

test('ending_soon and newest sorts order deals by urgency and drop time', () => {
  const olderSoon = { ...bread, id: 'old-soon', pickupUntil: 1000, createdAt: 100 }
  const newerLater = { ...milk, id: 'new-later', pickupUntil: 3000, createdAt: 500 }
  assert.deepEqual(findDeals([newerLater, olderSoon], { ...filters, sort: 'ending_soon' }).map(item => item.id), ['old-soon', 'new-later'])
  assert.deepEqual(findDeals([olderSoon, newerLater], { ...filters, sort: 'newest' }).map(item => item.id), ['new-later', 'old-soon'])
})
