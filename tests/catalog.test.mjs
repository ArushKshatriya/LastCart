import assert from 'node:assert/strict'
import test from 'node:test'
import { cartTotals, changeQuantity, findDeals, hasDietaryConflict, hasRequiredDietaryTag, parseIndiaPinResponse, rankSimilarDeals, savingsPercent } from '../packages/shared/catalog.mjs'
import { DEFAULT_API_ORIGIN, resolveApiConfig, safeOrigin } from '../apps/mobile/src/config.js'
import { parseVoiceBagItemsTranscript, parseVoiceListingTranscript } from '../apps/api/src/voice-parse.js'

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
  assert.equal(hasRequiredDietaryTag([]), false)
  assert.equal(hasRequiredDietaryTag(['dairy', 'gluten']), false)
  assert.equal(hasRequiredDietaryTag(['pure_veg']), true)
  assert.equal(hasRequiredDietaryTag(['non_veg', 'contains_egg']), true)
})

test('ending_soon and newest sorts order deals by urgency and drop time', () => {
  const olderSoon = { ...bread, id: 'old-soon', pickupUntil: 1000, createdAt: 100 }
  const newerLater = { ...milk, id: 'new-later', pickupUntil: 3000, createdAt: 500 }
  assert.deepEqual(findDeals([newerLater, olderSoon], { ...filters, sort: 'ending_soon' }).map(item => item.id), ['old-soon', 'new-later'])
  assert.deepEqual(findDeals([olderSoon, newerLater], { ...filters, sort: 'newest' }).map(item => item.id), ['new-later', 'old-soon'])
})

test('rankSimilarDeals matches fruits like Lychee with other fruits and excludes bread/milk', () => {
  const lychee = { ...bread, id: 'lychee', name: 'Lychee', category: 'Other', shopId: 's1' }
  const mango = { ...bread, id: 'mango', name: 'Alphonso Mango', category: 'Produce', shopId: 's2', distance: 0.6 }
  const strawberry = { ...bread, id: 'berry', name: 'Strawberry box', category: 'Produce', shopId: 's2', distance: 0.5 }
  const similar = rankSimilarDeals(lychee, [bread, milk, mango, strawberry])
  assert.deepEqual(similar.map(d => d.id), ['berry', 'mango'])
})

test('parseIndiaPinResponse rejects wrong-state POIs and prefers validated postcode/Nominatim centroids', () => {
  const postal = [{
    Status: 'Success',
    PostOffice: [{ Name: 'C D A (O) S.O', Block: 'Pune', District: 'Pune', State: 'Maharashtra' }],
  }]
  const photonDecoys = [
    {
      geometry: { coordinates: [73.7741, 18.5652] },
      properties: { countrycode: 'IN', postcode: '411001', state: 'Gujarat', city: 'Other', name: 'Wrong State POI' },
    },
    {
      geometry: { coordinates: [73.8807, 18.5334] },
      properties: { countrycode: 'IN', osm_value: 'postcode', state: 'Maharashtra', name: '411001' },
    },
  ]
  const parsedPhoton = parseIndiaPinResponse('411001', postal, photonDecoys, [])
  assert.equal(parsedPhoton?.latitude, 18.5334)
  assert.equal(parsedPhoton?.longitude, 73.8807)

  // When Photon lacks a postcode centroid, Nominatim centroid is used over arbitrary POIs
  const parsedNom = parseIndiaPinResponse('411001', postal, [
    { geometry: { coordinates: [73.8295, 18.5160] }, properties: { countrycode: 'IN', postcode: '411001', state: 'Maharashtra', name: 'Arbitrary POI' } },
  ], [
    { lat: '18.532987', lon: '73.879864', address: { state: 'Maharashtra', state_district: 'Pune' } },
  ])
  assert.equal(parsedNom?.latitude, 18.532987)
  assert.equal(parsedNom?.longitude, 73.879864)
})

test('mobile config enforces HTTPS-only in release builds and never ships in demo mode', () => {
  assert.equal(safeOrigin('http://localhost:8787', false), null)
  assert.equal(safeOrigin('http://192.168.1.10:8787', false), null)
  assert.equal(safeOrigin('https://user:pass@lastcart.arush-kshatriya.workers.dev', false), null)
  assert.equal(safeOrigin('https://lastcart.arush-kshatriya.workers.dev/v1', false), 'https://lastcart.arush-kshatriya.workers.dev')
  assert.equal(safeOrigin('http://192.168.1.10:8787', true), 'http://192.168.1.10:8787')

  // Release build ignores missing URL, cleartext HTTP, and 'demo' and uses HTTPS DEFAULT_API_ORIGIN
  assert.equal(resolveApiConfig({ rawUrl: undefined, devMode: false }).apiOrigin, DEFAULT_API_ORIGIN)
  assert.equal(resolveApiConfig({ rawUrl: 'http://localhost:8787', devMode: false }).apiOrigin, DEFAULT_API_ORIGIN)
  assert.equal(resolveApiConfig({ rawUrl: 'demo', devMode: false }).apiOrigin, DEFAULT_API_ORIGIN)

  // Dev build supports explicit 'demo' mode or local HTTP while defaulting cleanly to HTTPS
  assert.equal(resolveApiConfig({ rawUrl: 'demo', devMode: true }).apiOrigin, null)
  assert.equal(resolveApiConfig({ rawUrl: 'http://192.168.0.10:8787', devMode: true }).apiOrigin, 'http://192.168.0.10:8787')
  assert.equal(resolveApiConfig({ rawUrl: undefined, devMode: true }).apiOrigin, DEFAULT_API_ORIGIN)
  assert.equal(resolveApiConfig({ rawUrl: undefined, devMode: false }).privacyUrl, `${DEFAULT_API_ORIGIN}/privacy`)
  assert.equal(resolveApiConfig({ rawUrl: undefined, devMode: false }).billingUrl, `${DEFAULT_API_ORIGIN}/billing`)
  assert.equal(resolveApiConfig({ rawUrl: undefined, devMode: false }).termsUrl, `${DEFAULT_API_ORIGIN}/terms`)
})

test('parseVoiceListingTranscript parses English, Hindi, and Marathi voice descriptions', () => {
  const now = Date.UTC(2026, 11, 25, 10, 0, 0)
  const en = parseVoiceListingTranscript('10 pav bhaji buns expiring tomorrow, MRP 80, sell 45', now)
  assert.equal(en?.stock, '10')
  assert.equal(en?.original, '80')
  assert.equal(en?.price, '45')
  assert.equal(en?.category, 'Bakery')
  assert.equal(en?.dateAt, '2026-12-26')
  assert.match(en?.name ?? '', /Pav Bhaji Buns/i)
  assert.ok(en?.dietary?.includes('pure_veg'))

  const hi = parseVoiceListingTranscript('5 पनीर पैकेट कल एक्सपायर, MRP 100, 60 में बेचें', now)
  assert.equal(hi?.stock, '5')
  assert.equal(hi?.original, '100')
  assert.equal(hi?.price, '60')
  assert.equal(hi?.category, 'Dairy')
  assert.equal(hi?.dateAt, '2026-12-26')
  assert.ok(hi?.dietary?.includes('pure_veg'))

  const mr = parseVoiceListingTranscript('६ हापूस आंबे उद्या एक्सपायर, MRP २००, १२० ला विका', now)
  assert.equal(mr?.stock, '6')
  assert.equal(mr?.original, '200')
  assert.equal(mr?.price, '120')
  assert.equal(mr?.category, 'Produce')
  assert.equal(mr?.dateAt, '2026-12-26')

  // Explicit calendar dates ("on 29th December", "Jan 5", "30/12", Hindi/Marathi dates)
  const explicitEn = parseVoiceListingTranscript('8 sourdough loaves expiring on 29th December, MRP 120, sell for 60', now)
  assert.equal(explicitEn?.dateAt, '2026-12-29')
  assert.equal(explicitEn?.name, 'Sourdough Loaves')

  const nextYearEn = parseVoiceListingTranscript('4 milk packs best before Jan 5, MRP 80, sell for 40', now)
  assert.equal(nextYearEn?.dateAt, '2027-01-05')

  const slashDate = parseVoiceListingTranscript('12 croissants expiry 30/12/2026, MRP 90, sell for 45', now)
  assert.equal(slashDate?.dateAt, '2026-12-30')

  const bareDayHi = parseVoiceListingTranscript('5 पनीर पैकेट 30 तारीख को एक्सपायर, MRP 100, 60 में बेचें', now)
  assert.equal(bareDayHi?.dateAt, '2026-12-30')
})

test('parseVoiceBagItemsTranscript parses single and multiple surprise bag items across EN/HI/MR', () => {
  const single = parseVoiceBagItemsTranscript('2 butter croissants MRP 60')
  assert.equal(single.length, 1)
  assert.equal(single[0].qty, 2)
  assert.equal(single[0].name, 'Butter Croissants')
  assert.equal(single[0].mrp, '60')

  const multi = parseVoiceBagItemsTranscript('1 पनीर पैकेट MRP 90 और 2 पाव भाजी बन MRP 30, 3 हापूस आंबे MRP 120')
  assert.equal(multi.length, 3)
  assert.equal(multi[0].qty, 1)
  assert.equal(multi[0].mrp, '90')
  assert.equal(multi[1].qty, 2)
  assert.equal(multi[1].mrp, '30')
  assert.equal(multi[2].qty, 3)
  assert.equal(multi[2].mrp, '120')
})
