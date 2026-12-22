import { sendModerationAlerts } from '../apps/api/src/report-alerts.js'
import { enqueueExpiryReminders, sendPendingDropAlerts, sendPendingPush } from '../apps/api/src/push.js'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { app } from '../apps/api/src/worker.js'
import { locateShopAddress } from '../apps/api/src/shop-address.js'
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
  await DB.setup('apps/api/migrations/0001_market.sql', 'apps/api/migrations/0002_operations.sql', 'apps/api/migrations/0003_accounts_and_delivery.sql', 'apps/api/migrations/0004_account_cleanup.sql', 'apps/api/migrations/0005_merchant_address.sql', 'apps/api/migrations/0006_merchant_billing.sql', 'apps/api/migrations/0007_listing_details.sql', 'apps/api/migrations/0008_report_moderation.sql', 'apps/api/migrations/0009_integrity_fixes.sql', 'apps/api/migrations/0010_improvements.sql', 'apps/api/migrations/0011_second_pass.sql', 'apps/api/migrations/0012_marketplace_features.sql', 'apps/api/migrations/0013_ratings_and_dietary.sql', 'apps/api/migrations/0014_ux_and_discovery.sql', 'apps/api/seed.sql')
  const env = { DB, ALLOW_TEST_RESERVATIONS: '1', PICKUP_SECRET: pickupSecret, MERCHANT_KEY: merchantKey, MERCHANT_SHOP_ID: shopId }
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

test('merchant review publishes a searchable batch and recall cancels outstanding pickups', async t => {
  const { request, guest, reserve, stock } = await fixture(t)
  const now = Date.now()
  const payload = {
    termsVersion: '2026-12-09', name: 'Sesame bagel', description: 'Freshly baked', notes: 'Contains sesame', brand: 'The Bakehouse', category: 'Bakery', pricePaise: 4200,
    originalPaise: 8000, stock: 3, dateType: 'Best before',
    dateAt: now + 7_200_000, pickupUntil: now + 3_600_000,
  }
  const path = '/v1/merchant/batches'
  assert.equal((await request(path, { method: 'POST', payload })).status, 401)
  const batch = await request(path, { method: 'POST', payload, token: merchantKey })
  assert.equal(batch.status, 201)
  const browse = '/v1/deals?locality=Thane%20West&q=sesame'
  assert.equal((await request(browse)).body.items.length, 0)
  const operator = 'verified-operator-key-long-enough-for-tests'
  const review = await request('/v1/operator/listing-review/' + batch.body.id, {
    method: 'POST', token: operator, payload: { decision: 'approved' }, overrides: { OPERATOR_KEY: operator },
  })
  assert.equal(review.status, 200)
  const [published] = (await request(browse)).body.items
  assert.equal(published.id, batch.body.id)
  assert.equal(published.description, 'Freshly baked')
  assert.equal(published.notes, 'Contains sesame')
  const saved = () => request('/v1/deals/saved', { method: 'POST', payload: { ids: [batch.body.id] } })
  assert.equal((await saved()).body.items[0].id, batch.body.id)
  const customer = await guest()
  const order = await reserve(customer, 'recall', [{ batchId: batch.body.id, quantity: 1 }])
  assert.equal(order.status, 201)
  assert.equal(await stock(batch.body.id), 2)
  const recall = await request(`${path}/${batch.body.id}/suspend`, { method: 'POST', token: merchantKey })
  assert.equal(recall.status, 200)
  assert.equal((await request(browse)).body.items.length, 0)
  assert.equal((await request(`/v1/reservations/${order.body.id}`, { token: customer })).body.status, 'cancelled')
  assert.equal(await stock(batch.body.id), 3)
  const soldOut = await request(`${path}/${batch.body.id}/sold-out`, { method: 'POST', token: merchantKey })
  assert.equal(soldOut.status, 200)
  assert.equal(await stock(batch.body.id), 0)
  assert.deepEqual((await saved()).body.items, [])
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

test('each sign-in method is advertised only when its server configuration is ready', async t => {
  const { request } = await fixture(t)
  const settings = {
    BETTER_AUTH_URL: 'https://lastcart.example.test',
    BETTER_AUTH_SECRET: 'local-test-auth-secret-not-for-production',
    GOOGLE_CLIENT_ID: 'local-google-client-id',
    GOOGLE_CLIENT_SECRET: 'local-google-client-secret',
  }
  const base = await request('/v1/capabilities')
  assert.equal(base.body.accounts, false)
  assert.equal(base.body.emailAuth, false)
  assert.equal(base.body.googleAuth, false)
  const google = await request('/v1/capabilities', { overrides: settings })
  assert.equal(google.body.accounts, true)
  assert.equal(google.body.emailAuth, false)
  assert.equal(google.body.googleAuth, true)
  const local = await request('/v1/capabilities', {
    overrides: { ...settings, BETTER_AUTH_URL: 'http://localhost:8787', RESEND_API_KEY: 'test', AUTH_EMAIL_FROM: 'hi@example.test' },
  })
  assert.equal(local.body.accounts, true)
  assert.equal(local.body.emailAuth, true)
  assert.equal(local.body.googleAuth, false)
})

test('configured Google login initializes OAuth without granting an app session', async t => {
  const { DB } = await fixture(t)
  const host = 'https://lastcart.example.test'
  const env = {
    DB,
    BETTER_AUTH_URL: host,
    BETTER_AUTH_SECRET: 'local-test-auth-secret-not-for-production',
    GOOGLE_CLIENT_ID: 'local-google-client-id',
    GOOGLE_CLIENT_SECRET: 'local-google-client-secret',
  }
  const response = await app.request(host + '/api/auth/sign-in/social', {
    method: 'POST',
    headers: { Origin: host, 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'google', callbackURL: '/merchant' }),
  }, env)
  const body = await response.json()
  assert.equal(response.status, 200, JSON.stringify(body))
  const url = new URL(body.url)
  assert.equal(url.hostname, 'accounts.google.com')
  assert.equal(url.searchParams.get('redirect_uri'), host + '/api/auth/callback/google')
  assert.ok(url.searchParams.get('state')?.length)
  assert.ok(url.searchParams.get('code_challenge')?.length)
  assert.equal(response.headers.get('set-auth-token'), null)
})

test('email sign-up requires verification and yields a signed bearer session after sign-in', async t => {
  const { DB } = await fixture(t)
  const host = 'https://lastcart.example.test'
  const env = {
    DB,
    BETTER_AUTH_URL: host,
    BETTER_AUTH_SECRET: 'local-test-auth-secret-not-for-production',
    RESEND_API_KEY: 'local-fake-mail-key',
    AUTH_EMAIL_FROM: 'help@example.test',
  }
  let verification
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(String(url), 'https://api.resend.com/emails')
    verification = JSON.parse(options.body).text
    return Response.json({ id: 'test-message' })
  })
  const post = (path, body) => app.request(host + path, {
    method: 'POST',
    headers: { Origin: host, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, env)
  const login = { email: 'sample@example.test', password: 'sample8!' }
  const signup = await post('/api/auth/sign-up/email', { ...login, name: 'Sample User', callbackURL: host + '/account/verified' })
  assert.equal(signup.status, 200)
  assert.equal((await post('/api/auth/sign-in/email', login)).status, 403)
  assert.equal(new URL(verification).origin, host)
  const verified = await app.request(verification, {}, env)
  assert.equal(verified.status, 302)
  const signedIn = await post('/api/auth/sign-in/email', login)
  assert.equal(signedIn.status, 200, await signedIn.clone().text())
  const token = signedIn.headers.get('set-auth-token')
  assert.ok(token?.includes('.'))
  const profile = await app.request(host + '/v1/customer/account', {
    headers: { Authorization: `Bearer ${token}` },
  }, env)
  assert.equal(profile.status, 200)
  assert.equal((await profile.json()).email, login.email)
  const sessionCookie = signedIn.headers.getSetCookie().find(value => value.includes('session_token=')).split(';')[0]
  const cookieHeaders = { Cookie: sessionCookie, 'X-LastCart-Session': '1' }
  assert.equal((await app.request(host + '/v1/customer/account', { headers: cookieHeaders }, env)).status, 200)
  assert.equal((await app.request(host + '/v1/customer/account', {
    headers: { ...cookieHeaders, Origin: 'https://other.example.test' },
  }, env)).status, 401)
  assert.equal((await app.request(host + '/v1/customer/account', {
    headers: { Cookie: sessionCookie },
  }, env)).status, 401)
  assert.equal((await app.request(host + '/v1/customer/account', {
    headers: { Authorization: `Bearer ${token.split('.')[0]}` },
  }, env)).status, 401)
})

test('public checkout rejects unpaid reservations without changing inventory', async t => {
  const { request, guest, stock } = await fixture(t)
  const token = await guest()
  const id = 'local-1'
  const before = await stock(id)
  const result = await request('/v1/reservations', {
    method: 'POST', token, key: 'disabled-checkout', payload: { shopId, items: [{ batchId: id, quantity: 1 }] },
    overrides: { ALLOW_TEST_RESERVATIONS: undefined },
  })
  assert.equal(result.status, 403)
  assert.equal(result.body.error, 'unpaid_reservations_disabled')
  assert.equal(await stock(id), before)
})

test('Radar finds verified shops by distance across localities and excludes shops without discounts', async t => {
  const { request, DB } = await fixture(t)
  await DB.prepare('INSERT INTO shops VALUES (?,?,?,?,?,?)').bind('verified-empty', 'No deals yet', 'Thane West', 19.218, 72.979, 1).run()
  await DB.prepare('INSERT INTO shops VALUES (?,?,?,?,?,?)').bind('unverified', 'Pending shop', 'Thane West', 19.218, 72.977, 0).run()
  await DB.prepare('UPDATE batches SET price_paise=original_paise WHERE shop_id=?').bind('thane-basket').run()
  const near = radius => request('/v1/shops/nearby', {
    method: 'POST', payload: { latitude: 19.2183, longitude: 72.9781, radius },
  })
  const narrow = await near(3)
  assert.equal(narrow.status, 200)
  assert.ok(narrow.body.items.length > 0)
  assert.ok(narrow.body.items.every(shop => shop.id !== 'verified-empty' && shop.id !== 'thane-basket' && shop.dealCount > 0))
  assert.ok(narrow.body.items.every(shop => shop.distance <= 3 && shop.id !== 'unverified'))
  const wide = await near(25)
  assert.ok(wide.body.items.some(shop => shop.locality === 'Mumbai'))
  assert.ok(wide.body.items.every((shop, index, list) => index === 0 || list[index - 1].distance <= shop.distance))
  assert.equal((await near(26)).status, 400)
  const shopDeals = await request('/v1/deals?locality=Thane%20West&shopId=thane-bakehouse')
  assert.ok(shopDeals.body.items.length > 0)
  assert.ok(shopDeals.body.items.every(deal => deal.shopId === 'thane-bakehouse'))
})

test('street selection scopes Explore results to coordinates instead of the initial locality', async t => {
  const { request } = await fixture(t)
  const nearby = (latitude, longitude, radius) => request('/v1/deals/nearby', {
    method: 'POST', payload: { locality: 'Thane West', latitude, longitude, radius },
  })
  const mumbai = await nearby(19.067, 72.879, 3)
  assert.equal(mumbai.status, 200)
  assert.ok(mumbai.body.items.length > 0)
  assert.ok(mumbai.body.items.every(deal => deal.shopId === 'mumbai-bakehouse' && deal.distance <= 3))
  assert.deepEqual((await nearby(18.52, 73.85, 3)).body.items, [])
  assert.equal((await nearby(91, 72.879, 3)).status, 400)
})

test('shop geocoding ignores wrong streets and postal codes', async () => {
  const address = { shopNumber: '12', street: 'Station Road', city: 'Thane', state: 'Maharashtra', pin: '400601' }
  const feature = (street, postcode, coordinates) => ({
    properties: { countrycode: 'IN', postcode, street, housenumber: '12' },
    geometry: { coordinates },
  })
  const response = features => async () => Response.json({ features })
  const wrong = feature('Different Road', '400601', [72.1, 19.1])
  assert.equal(await locateShopAddress(address, {}, response([wrong])), null)
  assert.deepEqual(await locateShopAddress(address, {}, response([
    wrong, feature('Station Road', '400602', [72.2, 19.2]),
    feature('Station Road', '400601', [72.978, 19.218]),
  ])), { longitude: 72.978, latitude: 19.218 })
})

test('dangerous listings consume no credit and the fourth listing requires a plan', async t => {
  const { request } = await fixture(t)
  const now = Date.now()
  const payload = {
    name: 'Fresh bread', brand: 'Bakehouse', category: 'Other', pricePaise: 1000, originalPaise: 2000,
    stock: 2, dateType: 'Best before', dateAt: now + 7200000, pickupUntil: now + 3600000, termsVersion: '2026-12-09',
  }
  const submit = body => request('/v1/merchant/batches', { method: 'POST', token: merchantKey, payload: body })
  assert.equal((await submit({ ...payload, brand: undefined })).status, 400)
  assert.equal((await request('/v1/deals?locality=Thane%20West&category=Other')).status, 200)
  assert.equal((await submit({ ...payload, stock: 2.5 })).status, 400)
  assert.equal((await submit({ ...payload, pricePaise: 1701 })).body.error, 'discount_too_low')
  const blocked = await submit({ ...payload, notes: 'Pistol ammunition' })
  assert.equal(blocked.status, 422)
  const results = await Promise.all(Array.from({ length: 4 }, () => submit({ ...payload, pricePaise: 1700 })))
  assert.deepEqual(results.map(result => result.status).sort(), [201, 201, 201, 402])
  const operator = 'verified-operator-key-long-enough-for-tests'
  const grant = () => request('/v1/operator/merchant-billing/grant', {
    method: 'POST', token: operator, payload: { shopId, reference: 'test-payment-1', plan: 'item' },
    overrides: { OPERATOR_KEY: operator },
  })
  assert.equal((await grant()).status, 201)
  assert.equal((await grant()).status, 409)
  assert.equal((await submit(payload)).status, 201)
  assert.equal((await submit(payload)).status, 402)
})

test('anti-griefing moderation requires 3 generic reports or 2 safety reports and queues one email', async t => {
  const { request, DB, guest } = await fixture(t)
  const token = await guest()
  const reports = '/v1/customer/reports'
  assert.equal((await request(reports, { method: 'POST', token, payload: { batchId: 'local-1', reason: 'listing_inaccurate' } })).status, 400)
  assert.equal((await request(reports, { method: 'POST', token, payload: { batchId: 'local-1', reason: 'item_damaged' } })).status, 403)
  for (const user of ['auth_first', 'auth_second', 'auth_third', 'guest-third']) {
    await DB.prepare('INSERT INTO users VALUES(?,?)').bind(user, Date.now()).run()
  }
  const report = (batchId, user, reason) => DB.prepare(`
    INSERT INTO customer_reports(id,user_id,batch_id,reason,details,created_at,target)
    VALUES(?,?,?,?,?,?,'item') ON CONFLICT(user_id,batch_id,reason) DO NOTHING
  `).bind(crypto.randomUUID(), user, batchId, reason, 'Shop explanation', Date.now()).run()
  await report('local-1', 'auth_first', 'item_damaged')
  await report('local-1', 'auth_first', 'item_damaged')
  await report('local-1', 'auth_second', 'wrong_price')
  await report('local-1', 'guest-third', 'item_damaged')
  await report('local-1', 'auth_second', 'item_damaged')
  const browse = () => request('/v1/deals?locality=Thane%20West&q=sourdough')
  // Two generic reports without order history must NOT auto-hide a shop's listing
  assert.equal((await browse()).body.items.length, 1)
  // Third distinct verified account DOES hide it
  await report('local-1', 'auth_third', 'item_damaged')
  assert.deepEqual((await browse()).body.items, [])
  // Safety reports (unsafe_product) still hide immediately at 2 distinct verified accounts
  await report('local-6', 'auth_first', 'unsafe_product')
  assert.equal((await request('/v1/deals?locality=Thane%20West&q=croissant')).body.items.length, 1)
  await report('local-6', 'auth_second', 'unsafe_product')
  assert.deepEqual((await request('/v1/deals?locality=Thane%20West&q=croissant')).body.items, [])
  let deliveryCount = 0
  const deliver = async (_url, options) => {
    deliveryCount++
    const body = JSON.parse(options.body)
    assert.deepEqual(body.to, ['moderator@example.test'])
    return new Response('{}')
  }
  const env = { DB, RESEND_API_KEY: 'test-key', AUTH_EMAIL_FROM: 'test@example.test', REPORT_ALERT_EMAIL: 'moderator@example.test' }
  await sendModerationAlerts(env, deliver)
  await sendModerationAlerts(env, deliver)
  assert.equal(deliveryCount, 2)
})

test('stock updates block suspended, rejected, expired batches and enforce upper bound', async t => {
  const { DB, request } = await fixture(t)
  const patch = (batchId, delta) => request(`/v1/merchant/batches/${batchId}`, {
    method: 'PATCH', token: merchantKey, payload: { delta },
  })
  assert.equal((await patch('local-1', 1)).status, 200)
  assert.equal((await patch('local-1', 999)).status, 200)
  await DB.prepare("UPDATE batches SET stock=9999 WHERE id='local-1'").run()
  assert.equal((await patch('local-1', 1)).status, 409)
  assert.equal((await request('/v1/merchant/batches/local-1/suspend', { method: 'POST', token: merchantKey })).status, 200)
  assert.equal((await patch('local-1', 1)).status, 409)
  await DB.prepare("UPDATE batches SET suspended=0, moderation_status='rejected' WHERE id='local-1'").run()
  assert.equal((await patch('local-1', 1)).status, 409)
  await DB.prepare("UPDATE batches SET moderation_status='approved', pickup_until=? WHERE id='local-1'").bind(Date.now() - 1000).run()
  assert.equal((await patch('local-1', 1)).status, 409)
})

test('deleting sole shop owner suspends shop listings and revokes merchant credentials', async t => {
  const { DB, request, stock } = await fixture(t)
  const now = Date.now()
  await DB.batch([
    DB.prepare("INSERT INTO auth_user VALUES('owner1','Owner','owner1@example.test',1,NULL,?,?)").bind(now, now),
    DB.prepare("INSERT INTO users VALUES('auth_owner1',?)").bind(now),
    DB.prepare("INSERT INTO shops VALUES('owned-shop','Owned Shop','Thane West',19.218,72.976,1)"),
    DB.prepare("INSERT INTO merchant_memberships VALUES('auth_owner1','owned-shop',1)"),
    DB.prepare("INSERT INTO merchant_credentials VALUES('deadbeef','owned-shop','Owner key',?,NULL)").bind(now),
    DB.prepare("INSERT INTO batches(id,product_id,shop_id,price_paise,original_paise,stock,date_type,date_at,pickup_until) VALUES('owned-batch','bread','owned-shop',4800,12000,3,'Best before',?,?)").bind(now + 7_200_000, now + 3_600_000),
    DB.prepare("INSERT INTO users VALUES('buyer1',?)").bind(now),
    DB.prepare("INSERT INTO orders(id,user_id,shop_id,idempotency_key,request_hash,created_at,expires_at,pickup_hash) VALUES('owned-order','buyer1','owned-shop','k1','h1',?,?,'p1')").bind(now, now + 60_000),
    DB.prepare("INSERT INTO order_items VALUES('owned-order','owned-batch',1,4800,12000)"),
  ])
  assert.equal(await stock('owned-batch'), 2)
  await DB.prepare("DELETE FROM auth_user WHERE id='owner1'").run()
  assert.equal((await DB.prepare("SELECT verified FROM shops WHERE id='owned-shop'").first()).verified, 0)
  assert.equal((await DB.prepare("SELECT suspended FROM batches WHERE id='owned-batch'").first()).suspended, 1)
  assert.equal((await DB.prepare("SELECT status FROM orders WHERE id='owned-order'").first()).status, 'cancelled')
  assert.ok((await DB.prepare("SELECT revoked_at FROM merchant_credentials WHERE key_hash='deadbeef'").first()).revoked_at != null)
  assert.equal(await stock('owned-batch'), 3)
  assert.equal((await request('/v1/deals?locality=Thane%20West&shopId=owned-shop')).body.items.length, 0)
})

test('shop discovery by shopId works across localities and rejects unverified reservations', async t => {
  const { DB, request, guest } = await fixture(t)
  const cross = await request('/v1/deals?locality=Thane%20West&shopId=mumbai-bakehouse')
  assert.equal(cross.status, 200)
  assert.ok(cross.body.items.length > 0)
  assert.ok(cross.body.items.every(item => item.shopId === 'mumbai-bakehouse'))
  await DB.prepare("UPDATE shops SET verified=0 WHERE id='mumbai-bakehouse'").run()
  const token = await guest()
  const blocked = await request('/v1/reservations', {
    method: 'POST', token, key: 'unverified-shop',
    payload: { shopId: 'mumbai-bakehouse', items: [{ batchId: 'local-7', quantity: 1 }] },
  })
  assert.equal(blocked.status, 409)
  assert.equal((await request('/v1/merchant/batches', {
    token: merchantKey, overrides: { MERCHANT_SHOP_ID: 'mumbai-bakehouse' },
  })).status, 401)
})

test('spaced prohibited listing terms are blocked and invalid IDs return 404', async t => {
  const { request } = await fixture(t)
  const now = Date.now()
  const spaced = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Special v a p e kit', brand: 'Shop', category: 'Other', pricePaise: 1000, originalPaise: 2000,
      stock: 1, dateType: 'Best before', dateAt: now + 7_200_000, pickupUntil: now + 3_600_000, termsVersion: '2026-12-09',
    },
  })
  assert.equal(spaced.status, 422)
  assert.equal((await request('/v1/merchant/batches/bad$id/sold-out', { method: 'POST', token: merchantKey })).status, 404)
  assert.equal((await request('/v1/merchant/batches/bad$id', { method: 'PATCH', token: merchantKey, payload: { delta: 1 } })).status, 404)
})

test('merchant listings default showContact to false and omit phone unless opted in', async t => {
  const { DB, request } = await fixture(t)
  const now = Date.now()
  await DB.prepare("INSERT INTO users VALUES('owner-phone',?)").bind(now).run()
  await DB.prepare("INSERT INTO merchant_applications(id,user_id,shop_id,email,phone,license_number,status,created_at) VALUES('app-phone','owner-phone','thane-bakehouse','o@example.test','+919876543210','','approved',?)").bind(now).run()
  const batch = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Olive focaccia', brand: 'Bakehouse', category: 'Bakery', pricePaise: 4000, originalPaise: 8000,
      stock: 2, dateType: 'Best before', dateAt: now + 7_200_000, pickupUntil: now + 3_600_000, termsVersion: '2026-12-09',
    },
  })
  assert.equal(batch.status, 201)
  await DB.prepare("UPDATE batches SET moderation_status='approved' WHERE id=?").bind(batch.body.id).run()
  const [item] = (await request('/v1/deals?locality=Thane%20West&q=focaccia')).body.items
  assert.equal(item.shopPhone, null)
})

test('short 6-char pickup code redeems cleanly and rejects wrong shop', async t => {
  const { request, guest, reserve } = await fixture(t)
  const token = await guest()
  const order = (await reserve(token, 'short-1', [{ batchId: 'local-1', quantity: 1 }])).body
  assert.match(order.pickupShortCode, /^[2-9A-HJ-NP-Z]{6}$/)
  assert.equal((await request('/v1/merchant/pickups/redeem', {
    method: 'POST', token: merchantKey, payload: { code: order.pickupShortCode },
    overrides: { MERCHANT_SHOP_ID: 'thane-market' },
  })).status, 409)
  const redeemed = await request('/v1/merchant/pickups/redeem', {
    method: 'POST', token: merchantKey, payload: { code: order.pickupShortCode.toLowerCase() },
  })
  assert.equal(redeemed.status, 200)
  assert.equal(redeemed.body.status, 'collected')
  assert.equal((await request('/v1/merchant/pickups/redeem', {
    method: 'POST', token: merchantKey, payload: { code: order.pickupShortCode },
  })).status, 409)
})

test('customer stats aggregate across all collected orders and discovery supports any locality', async t => {
  const { DB, request, guest, reserve } = await fixture(t)
  const token = await guest()
  const order = (await reserve(token, 'stats-1', [{ batchId: 'local-1', quantity: 2 }])).body
  assert.equal((await request('/v1/merchant/pickups/redeem', {
    method: 'POST', token: merchantKey, payload: { code: order.pickupShortCode },
  })).status, 200)
  const stats = await request('/v1/customer/stats', { token })
  assert.deepEqual(stats.body, { completedOrders: 1, totalSavedPaise: (12000 - 4800) * 2 })
  await DB.prepare("INSERT INTO shops VALUES('pune-shop','Pune Bakery','Pune',18.52,73.85,1)").run()
  const now = Date.now()
  await DB.prepare("INSERT INTO batches(id,product_id,shop_id,price_paise,original_paise,stock,date_type,date_at,pickup_until) VALUES('pune-1','bread','pune-shop',4800,12000,3,'Best before',?,?)").bind(now + 7_200_000, now + 3_600_000).run()
  const pune = await request('/v1/deals?locality=Pune')
  assert.equal(pune.status, 200)
  assert.equal(pune.body.items[0].shopId, 'pune-shop')
})

test('operator can list and revoke merchant credentials and push notifications dead-letter after 5 failures', async t => {
  const { DB, request } = await fixture(t)
  const operator = 'integration-test-operator-key-not-for-production'
  const created = await request('/v1/operator/merchant-access', {
    method: 'POST', token: operator, payload: { shopId, label: 'Counter phone' }, overrides: { OPERATOR_KEY: operator },
  })
  assert.equal(created.status, 201)
  const list = await request(`/v1/operator/merchant-credentials?shopId=${shopId}`, {
    token: operator, overrides: { OPERATOR_KEY: operator },
  })
  assert.equal(list.status, 200)
  assert.equal(list.body.items.length, 1)
  const keyPrefix = list.body.items[0].keyPrefix
  const revoked = await request('/v1/operator/merchant-access/revoke', {
    method: 'POST', token: operator, payload: { shopId, keyPrefix }, overrides: { OPERATOR_KEY: operator },
  })
  assert.equal(revoked.status, 200)
  assert.equal((await request('/v1/merchant/batches', { token: created.body.accessKey })).status, 401)
  const opHtml = await app.request('/operator', {}, { DB })
  assert.equal(opHtml.status, 200)
  assert.match(await opHtml.text(), /LASTCART OPERATOR/)

  const now = Date.now()
  await DB.prepare("INSERT INTO users VALUES('push-user',?)").bind(now).run()
  await DB.prepare("INSERT INTO orders(id,user_id,shop_id,idempotency_key,request_hash,created_at,expires_at,pickup_hash) VALUES('push-ord','push-user','thane-bakehouse','pk','rh',?,?,'ph')").bind(now, now + 60_000).run()
  await DB.prepare("INSERT INTO push_devices VALUES('ExponentPushToken[abcdefghij1234]','push-user',?)").bind(now - 1000).run()
  t.mock.method(globalThis, 'fetch', async () => new Response('down', { status: 503 }))
  const env = { DB, ENABLE_PUSH: '1' }
  for (let attempt = 0; attempt < 5; attempt++) {
    await DB.prepare("UPDATE notifications SET push_lease_until=0 WHERE order_id='push-ord'").run()
    await sendPendingPush(env, now + attempt * 1000)
  }
  const row = await DB.prepare("SELECT push_state,push_attempts FROM notifications WHERE order_id='push-ord'").first()
  assert.equal(row.push_attempts, 5)
  assert.equal(row.push_state, 'failed')
})

test('second-pass: billing owner persists across co-owner delete, withdraw refunds credit, and operator suspend kills shop', async t => {
  const { DB, request, guest, reserve } = await fixture(t)
  const now = Date.now()
  // Create a shop with two co-owners where owner1 uses 2 free credits
  await DB.batch([
    DB.prepare("INSERT INTO auth_user VALUES('co1','Co1','co1@example.test',1,NULL,?,?)").bind(now, now),
    DB.prepare("INSERT INTO auth_user VALUES('co2','Co2','co2@example.test',1,NULL,?,?)").bind(now, now),
    DB.prepare("INSERT INTO users VALUES('auth_co1',?)").bind(now),
    DB.prepare("INSERT INTO users VALUES('auth_co2',?)").bind(now),
    DB.prepare("INSERT INTO shops VALUES('co-shop','Co Shop','Thane West',19.218,72.976,1)"),
    DB.prepare("INSERT INTO merchant_applications(id,user_id,shop_id,email,phone,license_number,status,created_at) VALUES('co-app','auth_co1','co-shop','co1@example.test','+919876543210','','approved',?)").bind(now),
    DB.prepare("INSERT INTO merchant_billing_owners VALUES('co-shop','auth_co1',?)").bind(now),
    DB.prepare("INSERT INTO merchant_memberships VALUES('auth_co1','co-shop',1)"),
    DB.prepare("INSERT INTO merchant_memberships VALUES('auth_co2','co-shop',1)"),
    DB.prepare("INSERT INTO products VALUES('co-prod','Roll','Co','Bakery','bread')"),
    DB.prepare("INSERT INTO batches(id,product_id,shop_id,price_paise,original_paise,stock,date_type,date_at,pickup_until,moderation_status) VALUES('co-b1','co-prod','co-shop',4000,8000,2,'Best before',?,?,'pending')").bind(now + 7_200_000, now + 3_600_000),
    DB.prepare("INSERT INTO batches(id,product_id,shop_id,price_paise,original_paise,stock,date_type,date_at,pickup_until,moderation_status) VALUES('co-b2','co-prod','co-shop',4000,8000,2,'Best before',?,?,'pending')").bind(now + 7_200_000, now + 3_600_000),
  ])
  // Deleting co1 must keep co-shop live for co2 AND preserve freeUsed = 2 (freeRemaining = 1, NOT reset to 3!)
  await DB.prepare("DELETE FROM auth_user WHERE id='co1'").run()
  assert.equal((await DB.prepare("SELECT verified FROM shops WHERE id='co-shop'").first()).verified, 1)
  const billingAfter = await request('/v1/merchant/billing', {
    token: merchantKey, overrides: { MERCHANT_SHOP_ID: 'co-shop' },
  })
  assert.equal(billingAfter.body.freeRemaining, 1)

  // Withdrawing pending batch refunds its free credit back to 2
  assert.equal((await request('/v1/merchant/batches/co-b1/withdraw', {
    method: 'POST', token: merchantKey, overrides: { MERCHANT_SHOP_ID: 'co-shop' },
  })).status, 200)
  const billingRefund = await request('/v1/merchant/billing', {
    token: merchantKey, overrides: { MERCHANT_SHOP_ID: 'co-shop' },
  })
  assert.equal(billingRefund.body.freeRemaining, 2)

  // Operator suspend kills the shop, batches, memberships, credentials, and active pickups
  const buyer = await guest()
  const order = (await reserve(buyer, 'op-susp', [{ batchId: 'local-1', quantity: 1 }])).body
  const operator = 'integration-test-operator-key-not-for-production'
  const susp = await request(`/v1/operator/shops/${shopId}/suspend`, {
    method: 'POST', token: operator, overrides: { OPERATOR_KEY: operator },
  })
  assert.equal(susp.status, 200)
  assert.equal((await DB.prepare('SELECT verified FROM shops WHERE id=?').bind(shopId).first()).verified, 0)
  assert.equal((await DB.prepare('SELECT status FROM orders WHERE id=?').bind(order.id).first()).status, 'cancelled')
  assert.equal((await request('/v1/merchant/batches', { token: merchantKey })).status, 401)
})

test('second-pass: partial push rate-limit retries only throttled device and skips unsubscribed device', async t => {
  const { DB } = await fixture(t)
  const now = Date.now()
  const devOk = 'ExponentPushToken[deviceok123456]'
  const devRl = 'ExponentPushToken[devicetl123456]'
  await DB.batch([
    DB.prepare("INSERT INTO users VALUES('p2-user',?)").bind(now),
    DB.prepare("INSERT INTO push_devices VALUES(?,?,?)").bind(devOk, 'p2-user', now - 2000),
    DB.prepare("INSERT INTO push_devices VALUES(?,?,?)").bind(devRl, 'p2-user', now - 1000),
    DB.prepare("INSERT INTO orders(id,user_id,shop_id,idempotency_key,request_hash,created_at,expires_at,pickup_hash) VALUES('p2-ord','p2-user','thane-bakehouse','pk2','rh2',?,?,'ph2')").bind(now, now + 60_000),
  ])
  const sentTokens = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const batch = JSON.parse(options.body)
    sentTokens.push(batch.map(item => item.to))
    return Response.json({
      data: batch.map(item => item.to === devRl && sentTokens.length === 1
        ? { status: 'error', details: { error: 'MessageRateExceeded' } }
        : { status: 'ok' }),
    })
  })
  const env = { DB, ENABLE_PUSH: '1' }
  await sendPendingPush(env, now)
  await DB.prepare("UPDATE notifications SET push_lease_until=0 WHERE order_id='p2-ord'").run()
  await sendPendingPush(env, now + 1000)
  // First attempt sent to both; retry ONLY sent to devRl (no spam to devOk!)
  assert.equal(sentTokens.length, 2)
  assert.equal(sentTokens[0].length, 2)
  assert.deepEqual(sentTokens[1], [devRl])
  const note = await DB.prepare("SELECT push_state FROM notifications WHERE order_id='p2-ord'").first()
  assert.equal(note.push_state, 'submitted')
})

test('second-pass: nearby deals omits locality, merchant batches show active first, and bad address never clobbers verified shop', async t => {
  const { DB, request } = await fixture(t)
  // POST /v1/deals/nearby without locality works
  const nearby = await request('/v1/deals/nearby', {
    method: 'POST', payload: { latitude: 19.067, longitude: 72.879, radius: 3 },
  })
  assert.equal(nearby.status, 200)
  assert.ok(nearby.body.items.some(item => item.shopId === 'mumbai-bakehouse'))

  // Active batches come before expired batches even if older
  const now = Date.now()
  await DB.prepare("INSERT INTO batches(id,product_id,shop_id,price_paise,original_paise,stock,date_type,date_at,pickup_until,suspended) VALUES('expired-1','bread',?,4800,12000,1,'Best before',?,?,0)").bind(shopId, now - 1000, now - 2000).run()
  const list = await request('/v1/merchant/batches', { token: merchantKey })
  assert.notEqual(list.body.items[0].id, 'expired-1')
  assert.equal(list.body.items.at(-1).id, 'expired-1')

  // PATCH /v1/merchant/location must NOT clobber verified shop when geocoding fails
  await DB.prepare("INSERT INTO users VALUES('loc-user',?)").bind(now).run()
  await DB.prepare("INSERT INTO merchant_applications(id,user_id,shop_id,email,phone,license_number,status,created_at,address_json) VALUES('loc-app','loc-user',?,'l@example.test','+919876543210','','approved',?,'{}')").bind(shopId, now).run()
  t.mock.method(globalThis, 'fetch', async () => Response.json({ features: [] }))
  const failed = await request('/v1/merchant/location', {
    method: 'PATCH', token: merchantKey,
    payload: { shopNumber: '99', street: 'Fake Street', city: 'Thane', state: 'Maharashtra', pin: '400601' },
  })
  // Raw merchant API key is now blocked from changing shop address (account_required)
  assert.equal(failed.status, 403)
  assert.equal(failed.body.error, 'account_required')
  assert.equal((await DB.prepare('SELECT verified FROM shops WHERE id=?').bind(shopId).first()).verified, 1)
})

test('security hardening: headers, no PII leak, key scope, audit logs, oversized PUT, unverified stock, and corrupt address_json', async t => {
  const { DB, request } = await fixture(t)
  // 1. Security headers on HTTPS and JSON responses
  const res = await app.request('https://lastcart.example.test/health', {}, { DB })
  assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff')
  assert.equal(res.headers.get('X-Frame-Options'), 'DENY')
  assert.equal(res.headers.get('Referrer-Policy'), 'no-referrer')
  assert.equal(res.headers.get('Cross-Origin-Resource-Policy'), 'same-origin')
  assert.equal(res.headers.get('Strict-Transport-Security'), 'max-age=63072000; includeSubDomains')
  assert.match(res.headers.get('Content-Security-Policy'), /default-src 'none'/)

  // 2. Public discovery never leaks private columns
  const browse = await request('/v1/deals?locality=Thane%20West')
  for (const item of browse.body.items) {
    for (const forbidden of ['email', 'user_id', 'userId', 'password', 'key_hash', 'pickup_hash', 'pickup_short_hash', 'license_number', 'address_json']) {
      assert.equal(Object.hasOwn(item, forbidden), false, `leaked ${forbidden}`)
    }
  }

  // 3. Discovery rate limiting blocks DoS
  const limited = await request('/v1/deals/saved', {
    method: 'POST', payload: { ids: ['local-1'] },
    overrides: { MERCHANT_LIMIT: { limit: async () => ({ success: false }) } },
  })
  assert.equal(limited.status, 429)

  // 4. Oversized PUT .../image is rejected with 413
  const bigPut = await app.request('/v1/merchant/batches/local-1/image', {
    method: 'PUT', body: 'x'.repeat(9000),
  }, { DB })
  assert.equal(bigPut.status, 413)

  // 5. Operator actions write audit logs and invalid IDs return 404
  const operator = 'integration-test-operator-key-not-for-production'
  const opHeaders = { Authorization: `Bearer ${operator}` }
  assert.equal((await app.request('/v1/operator/listing-review/bad$id', {
    method: 'POST', headers: { ...opHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approved' }),
  }, { DB, OPERATOR_KEY: operator })).status, 404)
  const keyIssued = await request('/v1/operator/merchant-access', {
    method: 'POST', token: operator, payload: { shopId, label: 'Tablet' }, overrides: { OPERATOR_KEY: operator },
  })
  assert.equal(keyIssued.status, 201)
  const keyAudit = await DB.prepare("SELECT event FROM audit_logs WHERE shop_id=? AND event='operator_key_issued'").bind(shopId).first()
  assert.equal(keyAudit?.event, 'operator_key_issued')

  // 6. Malformed address_json in DB does not crash operator queue
  const now = Date.now()
  await DB.prepare("INSERT INTO users VALUES('bad-json-u',?)").bind(now).run()
  await DB.prepare("INSERT INTO shops VALUES('bad-json-s','Bad','Thane West',0,0,0)").run()
  await DB.prepare("INSERT INTO merchant_applications(id,user_id,shop_id,email,phone,license_number,status,created_at,address_json) VALUES('bad-json-a','bad-json-u','bad-json-s','b@example.test','+919876543210','','pending',?,'{corrupt')").bind(now).run()
  const apps = await request('/v1/operator/merchant-applications', {
    token: operator, overrides: { OPERATOR_KEY: operator },
  })
  assert.equal(apps.status, 200)
  assert.equal(apps.body.items[0].address, null)

  // 7. Unverified shop cannot mutate stock even directly in SQL
  await DB.prepare("UPDATE shops SET verified=0 WHERE id=?").bind(shopId).run()
  assert.equal((await request('/v1/merchant/batches/local-1', {
    method: 'PATCH', token: merchantKey, payload: { delta: 1 },
  })).status, 401)
})

test('marketplace features: surprise bags, pickup window separation, duplicate metadata, and follow-shop drop alerts', async t => {
  const { DB, request, guest, reserve } = await fixture(t)
  const now = Date.now()
  const pickupFrom = now + 600_000
  const pickupUntil = now + 3_600_000
  const dateAt = now + 7_200_000

  // 1. Invalid pickup window (pickupFrom >= pickupUntil) rejected
  const badWindow = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Invalid Bag', brand: 'Bakehouse', category: 'Bakery', listingKind: 'surprise_bag',
      pricePaise: 9900, originalPaise: 30000, stock: 3, dateType: 'Best before',
      pickupFrom: pickupUntil, pickupUntil, dateAt, termsVersion: '2026-12-09',
    },
  })
  assert.equal(badWindow.status, 400)

  // 2. Surprise bag with separate pickup window (pickupFrom < pickupUntil < dateAt)
  const created = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Evening Surprise Bag', brand: 'The Bakehouse', category: 'Bakery', listingKind: 'surprise_bag',
      description: 'Assorted fresh bread and pastries', notes: 'Contains gluten',
      pricePaise: 9900, originalPaise: 30000, stock: 4, dateType: 'Best before',
      pickupFrom, pickupUntil, dateAt, showContact: false, termsVersion: '2026-12-09',
    },
  })
  assert.equal(created.status, 201)

  // Merchant inventory returns full template metadata for duplicate/relist
  const inv = await request('/v1/merchant/batches', { token: merchantKey })
  const bagRow = inv.body.items.find(item => item.id === created.body.id)
  assert.equal(bagRow.listingKind, 'surprise_bag')
  assert.equal(bagRow.pickupFrom, pickupFrom)
  assert.equal(bagRow.pickupUntil, pickupUntil)
  assert.equal(bagRow.dateAt, dateAt)
  assert.equal(bagRow.originalPaise, 30000)
  assert.equal(bagRow.brand, 'The Bakehouse')

  // 3. Shop followers + radius check + drop alerts preference
  const followerNear = await guest()
  const followerFar = await guest()
  const followerMuted = await guest()
  const nearUser = (await DB.prepare('SELECT id FROM users ORDER BY created_at DESC LIMIT 3').all()).results
  assert.equal(nearUser.length, 3)

  // Near follower within 3 km of thane-bakehouse (19.218, 72.976)
  assert.equal((await request(`/v1/customer/follows/${shopId}`, {
    method: 'PUT', token: followerNear, payload: { latitude: 19.214, longitude: 72.977, radiusKm: 3 },
  })).status, 200)
  // Far follower (Pune, 120km+ away, 3 km radius) -> alert skipped
  assert.equal((await request(`/v1/customer/follows/${shopId}`, {
    method: 'PUT', token: followerFar, payload: { latitude: 18.52, longitude: 73.85, radiusKm: 3 },
  })).status, 200)
  // Muted follower disables dropAlerts
  assert.equal((await request(`/v1/customer/follows/${shopId}`, {
    method: 'PUT', token: followerMuted, payload: {},
  })).status, 200)
  const pref = await request('/v1/customer/preferences', {
    method: 'PATCH', token: followerMuted, payload: { dropAlerts: false },
  })
  assert.deepEqual(pref.body, { pickupUpdates: true, dropAlerts: false })

  // Register push devices for near & far followers
  const users = await DB.prepare("SELECT user_id, token_hash FROM sessions").all()
  const nearToken = 'ExponentPushToken[nearfollower123]'
  const farToken = 'ExponentPushToken[farfollower1234]'
  // Read user_ids directly via /v1/customer/follows or push-device put
  assert.equal((await app.request('/v1/customer/push-device', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${followerNear}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: nearToken }),
  }, { DB, ENABLE_PUSH: '1' })).status, 200)
  assert.equal((await app.request('/v1/customer/push-device', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${followerFar}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: farToken }),
  }, { DB, ENABLE_PUSH: '1' })).status, 200)

  assert.equal((await request('/v1/customer/follows', { token: followerNear })).body.items[0].shopId, shopId)

  // 4. Approve the surprise bag -> triggers queue_shop_drop_alerts & listingKind discovery
  const operator = 'verified-operator-key-long-enough-for-tests'
  assert.equal((await request(`/v1/operator/listing-review/${created.body.id}`, {
    method: 'POST', token: operator, payload: { decision: 'approved' }, overrides: { OPERATOR_KEY: operator },
  })).status, 200)

  const delivered = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    delivered.push(JSON.parse(options.body))
    return Response.json({ data: [{ status: 'ok' }] })
  })
  await sendPendingDropAlerts({ DB, ENABLE_PUSH: '1' }, now)
  // Only followerNear received the push; followerFar was outside radius; followerMuted wasn't queued
  assert.equal(delivered.length, 1)
  assert.equal(delivered[0][0].to, nearToken)
  assert.match(delivered[0][0].body, /Surprise bag: Evening Surprise Bag · ₹99/)

  // Discovery filter listingKind=surprise_bag finds it with art='bag' and separate pickupFrom/pickupUntil/dateAt
  const bags = await request('/v1/deals?locality=Thane%20West&listingKind=surprise_bag')
  assert.equal(bags.body.items.length, 1)
  assert.equal(bags.body.items[0].art, 'bag')
  assert.equal(bags.body.items[0].pickupFrom, pickupFrom)
  assert.equal(bags.body.items[0].pickupUntil, pickupUntil)
  assert.equal(bags.body.items[0].dateAt, dateAt)

  // Reservations expose item pickupFrom / pickupUntil
  const reserved = await reserve(followerNear, 'bag-order', [{ batchId: created.body.id, quantity: 1 }])
  assert.equal(reserved.status, 201)
  assert.equal(reserved.body.items[0].pickupFrom, pickupFrom)
  assert.equal(reserved.body.items[0].pickupUntil, pickupUntil)

  // Unfollow removes shop from list
  assert.equal((await request(`/v1/customer/follows/${shopId}`, { method: 'DELETE', token: followerNear })).status, 200)
  assert.equal((await request('/v1/customer/follows', { token: followerNear })).body.items.length, 0)
  assert.ok(users.results.length >= 3)
})

test('post-pickup ratings build verified shop score and dietary/allergen chips filter deals cleanly', async t => {
  const { DB, request, guest, reserve } = await fixture(t)
  const now = Date.now()
  const basePayload = {
    name: 'Jain Methi Khakhra', brand: 'Bakehouse', category: 'Pantry',
    pricePaise: 5000, originalPaise: 10000, stock: 5, dateType: 'Best before',
    pickupUntil: now + 3_600_000, dateAt: now + 7_200_000, termsVersion: '2026-12-09',
  }

  // Contradictory dietary tags are rejected
  assert.equal((await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey, payload: { ...basePayload, dietary: ['pure_veg', 'non_veg'] },
  })).status, 400)
  assert.equal((await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey, payload: { ...basePayload, dietary: ['vegan', 'dairy'] },
  })).status, 400)

  // Valid dietary + allergen tags save and filter cleanly
  const batch = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: { ...basePayload, dietary: ['pure_veg', 'jain', 'eggless', 'contains_nuts'] },
  })
  assert.equal(batch.status, 201)
  await DB.prepare("UPDATE batches SET moderation_status='approved' WHERE id=?").bind(batch.body.id).run()

  const inv = await request('/v1/merchant/batches', { token: merchantKey })
  const invItem = inv.body.items.find(item => item.id === batch.body.id)
  assert.deepEqual(invItem.dietary, ['pure_veg', 'jain', 'eggless', 'contains_nuts'])

  const filtered = await request('/v1/deals?locality=Thane%20West&dietary=pure_veg,jain')
  assert.equal(filtered.status, 200)
  assert.deepEqual(filtered.body.items.map(item => item.id), [batch.body.id])
  assert.deepEqual(filtered.body.items[0].dietary, ['pure_veg', 'jain', 'eggless', 'contains_nuts'])
  assert.equal(filtered.body.items[0].shopRating, null)

  // Post-pickup ratings require collected order, ownership, and allow only 1 rating
  const [buyer1, buyer2, stranger] = await Promise.all([guest(), guest(), guest()])
  const order1 = (await reserve(buyer1, 'rate-1', [{ batchId: 'local-1', quantity: 1 }])).body
  const order2 = (await reserve(buyer2, 'rate-2', [{ batchId: 'local-1', quantity: 1 }])).body

  // Uncollected order cannot be rated
  assert.equal((await request(`/v1/reservations/${order1.id}/rating`, {
    method: 'POST', token: buyer1, payload: { thumb: 'up', tags: ['fresh'] },
  })).status, 409)

  // Collect both orders
  for (const code of [order1.pickupShortCode, order2.pickupShortCode]) {
    assert.equal((await request('/v1/merchant/pickups/redeem', {
      method: 'POST', token: merchantKey, payload: { code },
    })).status, 200)
  }

  // Stranger cannot rate someone else's order
  assert.equal((await request(`/v1/reservations/${order1.id}/rating`, {
    method: 'POST', token: stranger, payload: { thumb: 'down', tags: ['wrong_item'] },
  })).status, 404)

  // Valid ratings: 1 up, 1 down -> 50% positive across 2 verified pickups
  const r1 = await request(`/v1/reservations/${order1.id}/rating`, {
    method: 'POST', token: buyer1, payload: { thumb: 'up', tags: ['good_value', 'fresh'] },
  })
  assert.equal(r1.status, 201)
  assert.equal((await request(`/v1/reservations/${order1.id}/rating`, {
    method: 'POST', token: buyer1, payload: { thumb: 'down', tags: [] },
  })).status, 409)
  assert.equal((await request(`/v1/reservations/${order2.id}/rating`, {
    method: 'POST', token: buyer2, payload: { thumb: 'down', tags: ['wrong_item'] },
  })).status, 201)

  const fetched = await request(`/v1/reservations/${order1.id}`, { token: buyer1 })
  assert.equal(fetched.body.rating.thumb, 'up')
  assert.deepEqual(fetched.body.rating.tags, ['good_value', 'fresh'])

  const dealsAfter = await request('/v1/deals?locality=Thane%20West&shopId=thane-bakehouse')
  assert.deepEqual(dealsAfter.body.items[0].shopRating, { up: 1, total: 2, scorePercent: 50 })

  const nearbyAfter = await request('/v1/shops/nearby', {
    method: 'POST', payload: { latitude: 19.218, longitude: 72.976, radius: 3 },
  })
  const bakehouse = nearbyAfter.body.items.find(shop => shop.id === shopId)
  assert.deepEqual(bakehouse.shopRating, { up: 1, total: 2, scorePercent: 50 })
})

test('ending_soon and newest sorts work with cursor pagination and orders include shop and savings metadata', async t => {
  const { DB, request, guest, reserve } = await fixture(t)
  const now = Date.now()
  const firstBatch = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Morning Croissant Box', brand: 'Bakehouse', category: 'Bakery',
      pricePaise: 6000, originalPaise: 15000, stock: 4, dateType: 'Use by',
      pickupUntil: now + 7_200_000, dateAt: now + 10_800_000, termsVersion: '2026-12-09',
    },
  })
  assert.equal(firstBatch.status, 201)
  const secondBatch = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Urgent Sourdough', brand: 'Bakehouse', category: 'Bakery',
      pricePaise: 4000, originalPaise: 10000, stock: 3, dateType: 'Use by',
      pickupUntil: now + 1_800_000, dateAt: now + 5_400_000, termsVersion: '2026-12-09',
    },
  })
  assert.equal(secondBatch.status, 201)
  await DB.prepare("UPDATE batches SET created_at=1000 WHERE id=?").bind(firstBatch.body.id).run()
  await DB.prepare("UPDATE batches SET created_at=2000 WHERE id=?").bind(secondBatch.body.id).run()
  await DB.prepare("UPDATE batches SET moderation_status='approved' WHERE id IN (?, ?)").bind(firstBatch.body.id, secondBatch.body.id).run()

  const endingSoon = await request('/v1/deals?locality=Thane%20West&sort=ending_soon&shopId=thane-bakehouse')
  assert.equal(endingSoon.status, 200)
  const urgentIdx = endingSoon.body.items.findIndex(item => item.id === secondBatch.body.id)
  const laterIdx = endingSoon.body.items.findIndex(item => item.id === firstBatch.body.id)
  assert.ok(urgentIdx >= 0 && laterIdx > urgentIdx)

  const page1 = await request('/v1/deals?locality=Thane%20West&sort=newest&limit=1')
  assert.equal(page1.status, 200)
  assert.equal(page1.body.items[0].id, secondBatch.body.id)
  const page2 = await request(`/v1/deals?locality=Thane%20West&sort=newest&limit=1&cursor=${encodeURIComponent(page1.body.nextCursor)}`)
  assert.equal(page2.status, 200)
  assert.equal(page2.body.items[0].id, firstBatch.body.id)

  const buyer = await guest()
  const order = await reserve(buyer, 'enriched-order', [{ batchId: secondBatch.body.id, quantity: 2 }])
  assert.equal(order.status, 201)
  assert.equal(order.body.shopName, 'The Bakehouse')
  assert.equal(order.body.shopLocality, 'Thane West')
  assert.equal(order.body.savingsPaise, 12000)
  assert.ok(order.body.createdAt > 0)
  assert.equal(order.body.items[0].art, 'bread')
  assert.equal(order.body.items[0].listingKind, 'item')

  const list = await request('/v1/reservations', { token: buyer })
  assert.equal(list.status, 200)
  assert.equal(list.body.items[0].shopName, 'The Bakehouse')
  assert.equal(list.body.items[0].savingsPaise, 12000)
})

test('expiry push reminders fire once at 10 minutes left and shop analytics summarizes 7-day impact', async t => {
  const { DB, request, guest, reserve } = await fixture(t)
  const [shopper, optedOutShopper] = await Promise.all([guest(), guest()])
  assert.equal((await request('/v1/customer/push-device', {
    method: 'PUT', token: shopper, payload: { token: 'ExponentPushToken[expiry-device-001]' }, overrides: { ENABLE_PUSH: '1' },
  })).status, 200)
  assert.equal((await request('/v1/customer/push-device', {
    method: 'PUT', token: optedOutShopper, payload: { token: 'ExponentPushToken[expiry-device-002]' }, overrides: { ENABLE_PUSH: '1' },
  })).status, 200)
  assert.equal((await request('/v1/customer/preferences', {
    method: 'PATCH', token: optedOutShopper, payload: { pickupUpdates: false },
  })).status, 200)

  const order1 = (await reserve(shopper, 'exp-1', [{ batchId: 'local-1', quantity: 1 }])).body
  const order2 = (await reserve(optedOutShopper, 'exp-2', [{ batchId: 'local-1', quantity: 1 }])).body
  const order3 = (await reserve(optedOutShopper, 'exp-3', [{ batchId: 'local-1', quantity: 1 }])).body

  // Outside 10-minute window: nothing enqueued yet
  assert.equal(await enqueueExpiryReminders(DB, order1.expiresAt - 12 * 60_000), 0)
  // Inside 10-minute window: only opted-in shopper receives reminder, and repeat cron is idempotent
  const reminderAt = order1.expiresAt - 10 * 60_000
  assert.equal(await enqueueExpiryReminders(DB, reminderAt), 1)
  assert.equal(await enqueueExpiryReminders(DB, order1.expiresAt - 5 * 60_000), 0)

  // Dispatch push and capture message sent to Expo
  const dispatched = []
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    dispatched.push({ url, payload: JSON.parse(init.body) })
    return {
      ok: true,
      status: 200,
      json: async () => ({ data: [{ status: 'ok', id: 'ticket-exp-1' }] }),
    }
  }
  try {
    await sendPendingPush({ DB, ENABLE_PUSH: '1', PICKUP_SECRET: pickupSecret }, reminderAt)
  } finally {
    globalThis.fetch = realFetch
  }
  const expiryPush = dispatched.flatMap(entry => entry.payload).find(msg => msg.data?.type === 'expiring_soon')
  assert.ok(expiryPush)
  assert.equal(expiryPush.to, 'ExponentPushToken[expiry-device-001]')
  assert.equal(expiryPush.body, `Your Sourdough loaf pickup expires in 10 min — show code ${order1.pickupShortCode}`)

  // Redeem order1, cancel order2, force order3 past expiry without running expireOrders, and add a new batch
  const beforeAnalytics = await request('/v1/merchant/analytics', { token: merchantKey })
  assert.equal(beforeAnalytics.status, 200)
  assert.equal((await request('/v1/merchant/pickups/redeem', {
    method: 'POST', token: merchantKey, payload: { code: order1.pickupShortCode },
  })).status, 200)
  assert.equal((await request(`/v1/reservations/${order2.id}/cancel`, { method: 'POST', token: optedOutShopper })).status, 200)
  await DB.prepare('UPDATE orders SET created_at=?, expires_at=? WHERE id=?').bind(Date.now() - 20_000, Date.now() - 1000, order3.id).run()
  const createdBatch = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Fresh Sourdough', brand: 'Bakehouse', category: 'Bakery',
      pricePaise: 5000, originalPaise: 10000, stock: 2, dateType: 'Use by',
      pickupUntil: Date.now() + 3_600_000, dateAt: Date.now() + 7_200_000, termsVersion: '2026-12-09',
    },
  })
  assert.equal(createdBatch.status, 201)

  assert.equal((await request('/v1/merchant/analytics', { token: shopper })).status, 401)
  const analytics = await request('/v1/merchant/analytics', { token: merchantKey })
  assert.equal(analytics.status, 200)
  assert.equal(analytics.body.windowDays, 7)
  assert.equal(analytics.body.itemsListed, beforeAnalytics.body.itemsListed + 1)
  assert.equal(analytics.body.pickupsCompleted, 1)
  assert.equal(analytics.body.cancelledOrExpired, 2)
  assert.equal(analytics.body.unitsRescued, 1)
  assert.equal(analytics.body.peakRescueHour?.count, 1)
  assert.match(analytics.body.peakRescueHour?.label, /IST$/)
})
