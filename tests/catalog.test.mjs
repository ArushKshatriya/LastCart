import assert from 'node:assert/strict'
import test from 'node:test'
import { cartTotals, changeQuantity, findDeals, savingsPercent } from '../packages/shared/catalog.mjs'

const bread = { id: 'bread', name: 'Sourdough loaf', category: 'Bakery', brand: 'Local Oven',
  shop: 'The Bakehouse', locality: 'Thane West', distance: 0.4, pricePaise: 4800, originalPaise: 12000, stock: 2 }
const milk = { ...bread, id: 'milk', name: 'Fresh milk', category: 'Dairy', distance: 0.2, pricePaise: 2500, originalPaise: 4000 }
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
