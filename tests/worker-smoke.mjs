import assert from 'node:assert/strict'
import { setTimeout } from 'node:timers/promises'

const origin = process.env.LASTCART_WORKER_URL
if (!origin) throw new Error('LASTCART_WORKER_URL must point to seeded test inventory')
async function request(path, { method = 'GET', body, token, key } = {}) {
  const response = await fetch(origin + path, {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(key && { 'Idempotency-Key': key }),
    },
    body: body && JSON.stringify(body),
  })
  return { status: response.status, data: await response.json() }
}

let ready
for (let attempt = 0; attempt < 45; attempt++) {
  ready = await request('/health').catch(() => null)
  if (ready?.status === 200) break
  await setTimeout(1000)
}
assert.equal(ready?.status, 200, 'Worker health check')
assert.equal((await request('/api/auth/ok')).status, 200, 'Better Auth initializes in the Worker')
const search = await request('/v1/deals?locality=Thane%20West&q=sourdough')
assert.equal(search.status, 200, JSON.stringify(search.data))
const deal = search.data.items.find(item => item.id === 'local-1')
assert.ok(deal?.stock, 'Sourdough inventory is seeded')
const guests = await Promise.all([1, 2].map(() => request('/v1/sessions/guest', { method: 'POST' })))
for (const guest of guests) assert.equal(guest.status, 201)
const race = await Promise.all(guests.map(({ data }, index) => request('/v1/reservations', {
  method: 'POST', token: data.token, key: `smoke-${index}`,
  body: { shopId: deal.shopId, items: [{ batchId: deal.id, quantity: deal.stock }] },
})))
assert.deepEqual(race.map(entry => entry.status).sort(), [201, 409], JSON.stringify(race.map(entry => entry.status)))
const order = race.find(entry => entry.status === 201).data
const redeems = await Promise.all([1, 2].map(() => request('/v1/merchant/pickups/redeem', {
  method: 'POST', token: process.env.LASTCART_TEST_MERCHANT_KEY, body: { code: order.pickupCode },
})))
assert.deepEqual(redeems.map(entry => entry.status).sort(), [200, 409])
console.log('Worker smoke passed: auth startup, FTS discovery, D1 stock contention and pickup replay protection')
