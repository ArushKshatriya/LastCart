import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { app } from '../apps/api/src/worker.js'
import { expireOrders } from '../apps/api/src/orders.js'
import { sqliteBinding } from '../apps/api/local/sqlite.mjs'

globalThis.crypto ??= webcrypto
const shopId = 'thane-bakehouse'
const pickupSecret = 'integration-test-secret-keep-out-of-production'
const merchantKey = 'integration-test-merchant-key-not-for-production'

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'lastcart-tests-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const DB = sqliteBinding(join(directory, 'market.sqlite'))
  await DB.setup('apps/api/migrations/0001_market.sql', 'apps/api/migrations/0002_operations.sql', 'apps/api/migrations/0003_accounts_and_delivery.sql', 'apps/api/migrations/0004_account_cleanup.sql', 'apps/api/seed.sql')
  const env = { DB, PICKUP_SECRET: pickupSecret, MERCHANT_KEY: merchantKey, MERCHANT_SHOP_ID: shopId }
  async function request(path, { method = 'GET', token, key, payload, overrides } = {}) {
    const response = await app.request(path, {
      method,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(key && { 'Idempotency-Key': key }),
        ...(payload && { 'Content-Type': 'application/json' }),
      },
      body: payload && JSON.stringify(payload),
    }, { ...env, ...overrides })
    return { status: response.status, body: await response.json() }
  }
  async function guest() {
    const result = await request('/v1/sessions/guest', { method: 'POST' })
    assert.equal(result.status, 201)
    return result.body.token
  }
  const reserve = (token, key, items) => request('/v1/reservations', {
    token, key, method: 'POST', payload: { shopId, items },
  })
  const stock = async id => (await DB.prepare('SELECT stock FROM batches WHERE id=?').bind(id).first()).stock
  return { request, guest, reserve, DB, stock }
}

test('discovery returns available batches, FTS and a stable next page', async t => {
  const { request } = await fixture(t)
  const path = '/v1/deals?locality=Thane%20West&sort=price&limit=1'
  const first = await request(path)
  assert.equal(first.status, 200)
  assert.equal(first.body.items[0].name, 'Fresh dairy milk')
  const second = await request(`${path}&cursor=${encodeURIComponent(first.body.nextCursor)}`)
  assert.equal(second.body.items[0].name, 'Baby spinach')
  const search = await request('/v1/deals?locality=Thane%20West&q=the%20bake')
  assert.deepEqual(search.body.items.map(item => item.id), ['local-1', 'local-6'])
  assert.equal((await request(`${path}&cursor=invalid`)).status, 400)
})

test('simultaneous last-stock attempts, idempotency, ownership and single-use pickup', async t => {
  const { DB, request, guest, stock, reserve } = await fixture(t)
  const [alice, bob] = await Promise.all([guest(), guest()])
  const item = { batchId: 'local-1', quantity: 1 }
  await DB.prepare("UPDATE batches SET stock=1 WHERE id='local-1'").run()
  const results = await Promise.all([reserve(alice, 'alice', [item]), reserve(bob, 'bob', [item])])
  assert.deepEqual(results.map(result => result.status).sort(), [201, 409])
  const winner = results.findIndex(result => result.status === 201)
  const [owner, stranger, key] = winner === 0 ? [alice, bob, 'alice'] : [bob, alice, 'bob']
  const order = results[winner].body
  assert.equal(order.totalPaise, 4800)
  assert.equal(await stock('local-1'), 0)
  assert.equal((await reserve(owner, key, [item])).body.pickupCode, order.pickupCode)
  assert.equal((await reserve(owner, key, [{ ...item, quantity: 2 }])).status, 409)
  assert.equal((await request(`/v1/reservations/${order.id}`, { token: stranger })).status, 404)
  const redeem = overrides => request('/v1/merchant/pickups/redeem', {
    method: 'POST', token: merchantKey, payload: { code: order.pickupCode }, overrides,
  })
  assert.equal((await redeem({ MERCHANT_SHOP_ID: 'thane-market' })).status, 409)
  assert.deepEqual((await Promise.all([redeem(), redeem()])).map(result => result.status).sort(), [200, 409])
  assert.equal(await stock('local-1'), 0)
})

test('failed multi-item reservation rolls back and stock releases once on expiry or cancellation', async t => {
  const { DB, request, guest, stock, reserve } = await fixture(t)
  const token = await guest()
  const item = { batchId: 'local-1', quantity: 1 }
  const failed = await reserve(token, 'batch', [item, { batchId: 'local-6', quantity: 99 }])
  assert.equal(failed.status, 409)
  assert.equal(await stock('local-1'), 6)
  const order = (await reserve(token, 'expiry', [item])).body
  await expireOrders(DB, order.expiresAt)
  await expireOrders(DB, order.expiresAt + 1)
  assert.equal(await stock('local-1'), 6)
  assert.equal((await request(`/v1/reservations/${order.id}`, { token })).body.status, 'expired')
  const cancelled = (await reserve(token, 'cancel', [item])).body
  const cancel = () => request(`/v1/reservations/${cancelled.id}/cancel`, { method: 'POST', token })
  assert.deepEqual((await Promise.all([cancel(), cancel()])).map(result => result.body.status), ['cancelled', 'cancelled'])
  assert.equal(await stock('local-1'), 6)
})

test('merchant publishes a searchable batch and recall cancels outstanding pickups', async t => {
  const { request, guest, reserve, stock } = await fixture(t)
  const now = Date.now()
  const payload = {
    name: 'Sesame bagel', brand: 'The Bakehouse', category: 'Bakery', pricePaise: 4200,
    originalPaise: 8000, stock: 3, dateType: 'Best before',
    dateAt: now + 7_200_000, pickupUntil: now + 3_600_000,
  }
  const path = '/v1/merchant/batches'
  assert.equal((await request(path, { method: 'POST', payload })).status, 401)
  const batch = await request(path, { method: 'POST', payload, token: merchantKey })
  assert.equal(batch.status, 201)
  const browse = '/v1/deals?locality=Thane%20West&q=sesame'
  assert.equal((await request(browse)).body.items[0].id, batch.body.id)
  const customer = await guest()
  const order = await reserve(customer, 'recall', [{ batchId: batch.body.id, quantity: 1 }])
  assert.equal(order.status, 201)
  assert.equal(await stock(batch.body.id), 2)
  const recall = await request(`${path}/${batch.body.id}/suspend`, { method: 'POST', token: merchantKey })
  assert.equal(recall.status, 200)
  assert.equal((await request(browse)).body.items.length, 0)
  assert.equal((await request(`/v1/reservations/${order.body.id}`, { token: customer })).body.status, 'cancelled')
  assert.equal(await stock(batch.body.id), 3)
})

test('operator provisions scoped merchant access, customer preferences protect inbox, and reports deduplicate', async t => {
  const { DB, request, guest, reserve } = await fixture(t)
  const operator = 'integration-test-operator-key-not-for-production'
  const provision = token => request('/v1/operator/merchant-access', {
    method: 'POST', token, payload: { shopId, label: 'Test owner' }, overrides: { OPERATOR_KEY: operator },
  })
  assert.equal((await provision('wrong')).status, 401)
  const access = await provision(operator)
  assert.equal(access.status, 201)
  const token = access.body.accessKey
  const stock = await request('/v1/merchant/batches', { token })
  assert.deepEqual(stock.body.items.map(item => item.id).sort(), ['local-1', 'local-6'])
  await DB.prepare('UPDATE merchant_credentials SET revoked_at=?').bind(Date.now()).run()
  assert.equal((await request('/v1/merchant/batches', { token })).status, 401)
  const guestKey = await guest()
  await request('/v1/customer/preferences', {
    method: 'PATCH', token: guestKey, payload: { pickupUpdates: false },
  })
  assert.equal((await reserve(guestKey, 'no-updates', [{ batchId: 'local-1', quantity: 1 }])).status, 201)
  assert.deepEqual((await request('/v1/customer/notifications', { token: guestKey })).body.items, [])
  const report = () => request('/v1/customer/reports', {
    method: 'POST', token: guestKey, payload: { batchId: 'local-1', reason: 'date_mismatch' },
  })
  assert.equal((await report()).status, 201)
  assert.equal((await report()).status, 200)
  assert.equal((await DB.prepare('SELECT count(*) AS count FROM customer_reports').first()).count, 1)
  const limited = await request('/v1/sessions/guest', {
    method: 'POST', overrides: { SIGNUP_LIMIT: { limit: async () => ({ success: false }) } },
  })
  assert.equal(limited.status, 429)
})

test('account cleanup cancels reservations and clears contact and device records', async t => {
  const { DB, stock } = await fixture(t)
  const now = Date.now()
  await DB.batch([
    DB.prepare("INSERT INTO auth_user VALUES('test','Test','sample@example.test',1,NULL,?,?)").bind(now, now),
    DB.prepare("INSERT INTO users VALUES('auth_test',?)").bind(now),
    DB.prepare("INSERT INTO push_devices VALUES('test-device','auth_test',?)").bind(now),
    DB.prepare("INSERT INTO orders(id,user_id,shop_id,idempotency_key,request_hash,created_at,expires_at,pickup_hash) VALUES('test-order','auth_test','thane-bakehouse','once','request',?,?,'pickup')").bind(now, now + 60_000),
    DB.prepare("INSERT INTO order_items VALUES('test-order','local-1',1,4800,12000)"),
  ])
  assert.equal(await stock('local-1'), 5)
  await DB.prepare("DELETE FROM auth_user WHERE id='test'").run()
  assert.equal(await stock('local-1'), 6)
  assert.equal((await DB.prepare("SELECT status FROM orders WHERE id='test-order'").first()).status, 'cancelled')
  assert.equal((await DB.prepare("SELECT count(*) AS count FROM notifications WHERE user_id='auth_test'").first()).count, 0)
  assert.equal((await DB.prepare("SELECT count(*) AS count FROM push_devices").first()).count, 0)
})
