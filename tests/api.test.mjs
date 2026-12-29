import { TERMS_VERSION, shopOpenState } from '@lastcart/shared'
import { sendModerationAlerts } from '../apps/api/src/report-alerts.js'
import { enqueueCravingAlerts, enqueueExpiryReminders, sendPendingDropAlerts, sendPendingPromoAlerts, sendPendingPush, triggerHappyHourDrops } from '../apps/api/src/push.js'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { app } from '../apps/api/src/worker.js'
import { locateShopAddress, resolveShopLocation } from '../apps/api/src/shop-address.js'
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
  await DB.setup('apps/api/migrations/0001_market.sql', 'apps/api/migrations/0002_operations.sql', 'apps/api/migrations/0003_accounts_and_delivery.sql', 'apps/api/migrations/0004_account_cleanup.sql', 'apps/api/migrations/0005_merchant_address.sql', 'apps/api/migrations/0006_merchant_billing.sql', 'apps/api/migrations/0007_listing_details.sql', 'apps/api/migrations/0008_report_moderation.sql', 'apps/api/migrations/0009_integrity_fixes.sql', 'apps/api/migrations/0010_improvements.sql', 'apps/api/migrations/0011_second_pass.sql', 'apps/api/migrations/0012_marketplace_features.sql', 'apps/api/migrations/0013_ratings_and_dietary.sql', 'apps/api/migrations/0014_ux_and_discovery.sql', 'apps/api/migrations/0015_batch_photos_and_caps.sql', 'apps/api/migrations/0016_account_profiles.sql', 'apps/api/migrations/0017_firebase_sessions.sql', 'apps/api/migrations/0018_system_auto_review.sql', 'apps/api/migrations/0019_web_billing_checkout.sql', 'apps/api/migrations/0020_upi_autopay_subscriptions.sql', 'apps/api/migrations/0021_happy_hour_cravings.sql', 'apps/api/migrations/0022_happy_hour_lead_time.sql', 'apps/api/migrations/0023_billing_portal_hub.sql', 'apps/api/migrations/0024_direct_upi_requests.sql', 'apps/api/seed.sql')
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

test('fast system review publishes a searchable batch immediately and recall cancels outstanding pickups', async t => {
  const { request, guest, reserve, stock } = await fixture(t)
  const now = Date.now()
  const payload = {
    termsVersion: '2026-12-09', name: 'Sesame bagel', description: 'Freshly baked', notes: 'Contains sesame', brand: 'The Bakehouse', category: 'Bakery', pricePaise: 4200,
    originalPaise: 8000, stock: 3, dateType: 'Best before', dietary: ['pure_veg'],
    dateAt: now + 7_200_000, pickupUntil: now + 3_600_000,
  }
  const path = '/v1/merchant/batches'
  assert.equal((await request(path, { method: 'POST', payload })).status, 401)
  const batch = await request(path, { method: 'POST', payload, token: merchantKey })
  assert.equal(batch.status, 201)
  assert.equal(batch.body.moderationStatus, 'approved')
  const browse = '/v1/deals?locality=Thane%20West&q=sesame'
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
  const login = { email: 'sample@example.test', password: 'Sample8!' }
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
    stock: 2, dateType: 'Best before', dietary: ['pure_veg'], dateAt: now + 7200000, pickupUntil: now + 3600000, termsVersion: '2026-12-09',
  }
  const submit = body => request('/v1/merchant/batches', { method: 'POST', token: merchantKey, payload: body })
  assert.equal((await submit({ ...payload, name: undefined })).status, 400)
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

  // Setting exact stock to 0 hides item from shopper deals and restoring stock makes it visible again
  const setZero = await request('/v1/merchant/batches/local-6', {
    method: 'PATCH', token: merchantKey, payload: { stock: 0 },
  })
  assert.equal(setZero.status, 200)
  assert.equal(setZero.body.stock, 0)
  assert.equal((await request('/v1/deals?locality=Thane%20West&q=croissant')).body.items.some(i => i.id === 'local-6'), false)
  const restock = await request('/v1/merchant/batches/local-6', {
    method: 'PATCH', token: merchantKey, payload: { stock: 4 },
  })
  assert.equal(restock.status, 200)
  assert.equal(restock.body.stock, 4)
  assert.equal((await request('/v1/deals?locality=Thane%20West&q=croissant')).body.items.some(i => i.id === 'local-6'), true)

  // Unlisting (/suspend) removes deal from shoppers, and mark out-of-stock (/sold-out) zeroes stock & removes deal
  assert.equal((await request('/v1/merchant/batches/local-6/sold-out', { method: 'POST', token: merchantKey })).status, 200)
  assert.equal((await request('/v1/deals?locality=Thane%20West&q=croissant')).body.items.some(i => i.id === 'local-6'), false)
  const invCheck = await request('/v1/merchant/batches', { token: merchantKey })
  const croissantInv = invCheck.body.items.find(i => i.id === 'local-6')
  assert.equal(croissantInv.stock, 0)
  assert.equal(croissantInv.suspended, 1)
  assert.equal(croissantInv.art, 'croissant')

  await DB.prepare("UPDATE batches SET stock=9999 WHERE id='local-1'").run()
  assert.equal((await patch('local-1', 1)).status, 409)
  assert.equal((await request('/v1/merchant/batches/local-1/suspend', { method: 'POST', token: merchantKey })).status, 200)
  assert.equal((await request('/v1/deals?locality=Thane%20West&q=Sourdough')).body.items.some(i => i.id === 'local-1'), false)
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
      stock: 1, dateType: 'Best before', dietary: ['pure_veg'], dateAt: now + 7_200_000, pickupUntil: now + 3_600_000, termsVersion: '2026-12-09',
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
      stock: 2, dateType: 'Best before', dietary: ['pure_veg'], dateAt: now + 7_200_000, pickupUntil: now + 3_600_000, termsVersion: '2026-12-09',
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
      name: 'Invalid Bag', brand: 'Bakehouse', category: 'Bakery', listingKind: 'surprise_bag', dietary: ['pure_veg'],
      pricePaise: 9900, originalPaise: 30000, stock: 3, dateType: 'Best before',
      pickupFrom: pickupUntil, pickupUntil, dateAt, termsVersion: '2026-12-09',
    },
  })
  assert.equal(badWindow.status, 400)

  // 2. Shop followers + radius check + drop alerts preference subscribe before batch drops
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

  // 3. Surprise bag with separate pickup window -> instant system approval queues drop alerts immediately
  const created = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Evening Surprise Bag', brand: 'The Bakehouse', category: 'Bakery', listingKind: 'surprise_bag',
      description: 'Assorted fresh bread and pastries', notes: 'Contains gluten', dietary: ['pure_veg'],
      pricePaise: 9900, originalPaise: 30000, stock: 4, dateType: 'Best before',
      pickupFrom, pickupUntil, dateAt, showContact: false, termsVersion: '2026-12-09',
    },
  })
  assert.equal(created.status, 201)
  assert.equal(created.body.moderationStatus, 'approved')

  // Merchant inventory returns full template metadata for duplicate/relist
  const inv = await request('/v1/merchant/batches', { token: merchantKey })
  const bagRow = inv.body.items.find(item => item.id === created.body.id)
  assert.equal(bagRow.listingKind, 'surprise_bag')
  assert.equal(bagRow.pickupFrom, pickupFrom)
  assert.equal(bagRow.pickupUntil, pickupUntil)
  assert.equal(bagRow.dateAt, dateAt)
  assert.equal(bagRow.originalPaise, 30000)
  assert.equal(bagRow.brand, 'The Bakehouse')

  // 4. Instant system approval on create -> triggers queue_shop_drop_alerts & listingKind discovery automatically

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

  // Followed shop list exposes active deal count and address/timings fields
  const followsCheck = await request('/v1/customer/follows', { token: followerNear })
  assert.equal(followsCheck.status, 200)
  assert.ok(followsCheck.body.items[0].dealCount >= 1)
  assert.ok('address' in followsCheck.body.items[0])
  assert.ok('openTime' in followsCheck.body.items[0])
  assert.ok('closeTime' in followsCheck.body.items[0])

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

  // Missing required dietary type (or allergen-only without diet type) is rejected
  assert.equal((await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey, payload: basePayload,
  })).status, 400)
  assert.equal((await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey, payload: { ...basePayload, dietary: ['dairy'] },
  })).status, 400)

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
      name: 'Morning Croissant Box', brand: 'Bakehouse', category: 'Bakery', dietary: ['pure_veg'],
      pricePaise: 6000, originalPaise: 15000, stock: 4, dateType: 'Use by',
      pickupUntil: now + 7_200_000, dateAt: now + 10_800_000, termsVersion: '2026-12-09',
    },
  })
  assert.equal(firstBatch.status, 201)
  const secondBatch = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Urgent Sourdough', brand: 'Bakehouse', category: 'Bakery', dietary: ['pure_veg'],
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
      name: 'Fresh Sourdough', brand: 'Bakehouse', category: 'Bakery', dietary: ['pure_veg'],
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

test('storefronts, upcoming pickups queue, active hold cap, markdown edits, and moderated photos work securely', async t => {
  const { DB, request, guest, reserve } = await fixture(t)
  const operatorKey = 'integration-test-operator-key-at-least-32-chars'
  const buyer = await guest()

  // Active unpaid hold limit caps simultaneous holds at 3 (atomic trigger)
  assert.equal((await reserve(buyer, 'hold-1', [{ batchId: 'local-1', quantity: 1 }])).status, 201)
  assert.equal((await reserve(buyer, 'hold-2', [{ batchId: 'local-1', quantity: 1 }])).status, 201)
  assert.equal((await reserve(buyer, 'hold-3', [{ batchId: 'local-1', quantity: 1 }])).status, 201)
  const hold4 = await reserve(buyer, 'hold-4', [{ batchId: 'local-1', quantity: 1 }])
  assert.equal(hold4.status, 409)
  assert.equal(hold4.body.error, 'active_hold_limit')
  assert.equal((await reserve(buyer, 'hold-3', [{ batchId: 'local-1', quantity: 1 }])).status, 200)

  // Merchant upcoming pickups queue masks short codes and omits PII
  const queue = await request('/v1/merchant/pickups', { token: merchantKey })
  assert.equal(queue.status, 200)
  assert.equal(queue.body.items.length, 3)
  assert.match(queue.body.items[0].pickupHint, /^••••[2-9A-HJ-NP-Z]{2}$/)
  assert.equal('userId' in queue.body.items[0], false)

  // Redeem + rate first hold -> storefront exposes score & tag breakdown
  const order1 = await reserve(buyer, 'hold-1', [{ batchId: 'local-1', quantity: 1 }])
  assert.equal((await request('/v1/merchant/pickups/redeem', {
    method: 'POST', token: merchantKey, payload: { code: order1.body.pickupShortCode },
  })).status, 200)
  assert.equal((await request(`/v1/reservations/${order1.body.id}/rating`, {
    method: 'POST', token: buyer, payload: { thumb: 'up', tags: ['fresh', 'good_value'] },
  })).status, 201)

  const storefront = await request(`/v1/shops/${shopId}`)
  assert.equal(storefront.status, 200)
  assert.equal(storefront.body.id, shopId)
  assert.equal(storefront.body.shopRating.scorePercent, 100)
  assert.equal(storefront.body.shopRating.tags.fresh, 1)
  assert.equal(storefront.body.shopRating.tags.good_value, 1)
  assert.equal((await request('/v1/shops/nonexistent-shop-xyz')).status, 404)

  // Live batch cost edit & pickup window extension enforce 15% floor and valid bounds
  const badMarkdown = await request('/v1/merchant/batches/local-1', {
    method: 'PATCH', token: merchantKey, payload: { pricePaise: 11000 },
  })
  assert.equal(badMarkdown.status, 422)
  assert.equal((await request('/v1/merchant/batches/local-1', {
    method: 'PATCH', token: merchantKey, payload: { pricePaise: 10201 },
  })).status, 422)
  assert.equal((await request('/v1/merchant/batches/local-1', {
    method: 'PATCH', token: merchantKey, payload: { pricePaise: 10200 },
  })).status, 200)
  const goodMarkdown = await request('/v1/merchant/batches/local-1', {
    method: 'PATCH', token: merchantKey, payload: { pricePaise: 3800, pickupUntil: Date.now() + 7_200_000 },
  })
  assert.equal(goodMarkdown.status, 200)
  assert.equal(goodMarkdown.body.pricePaise, 3800)

  // Photo upload enforces PNG/JPEG magic bytes and makes uploaded photos live after fast format check
  const invalidUpload = await app.request('http://localhost/v1/merchant/batches/local-1/image', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${merchantKey}`, 'Content-Type': 'application/octet-stream' },
    body: new Uint8Array([1, 2, 3, 4]),
  }, { DB, MERCHANT_KEY: merchantKey, MERCHANT_SHOP_ID: shopId })
  assert.equal(invalidUpload.status, 400)

  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13])
  const validUpload = await app.request('http://localhost/v1/merchant/batches/local-1/image', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${merchantKey}`, 'Content-Type': 'image/png' },
    body: pngBytes,
  }, { DB, MERCHANT_KEY: merchantKey, MERCHANT_SHOP_ID: shopId })
  assert.equal(validUpload.status, 200)
  const uploadBody = await validUpload.json()
  assert.equal(uploadBody.moderationStatus, 'approved')

  const publicAfter = await app.request(`http://localhost/v1/images/${uploadBody.imageKey.slice(6)}`, { method: 'GET' }, { DB })
  assert.equal(publicAfter.status, 200)
  assert.equal(publicAfter.headers.get('content-type'), 'image/png')
})

test('local HTTP auth accepts Expo Go and localhost origins while HTTPS keeps trustedOrigins strict', async t => {
  const { DB } = await fixture(t)
  const captured = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    captured.push(JSON.parse(options.body))
    return Response.json({ id: 'mail-1' })
  })

  const localBase = 'http://192.168.0.214:8787'
  const localEnv = {
    DB,
    BETTER_AUTH_URL: localBase,
    BETTER_AUTH_SECRET: 'local-test-auth-secret-not-for-production',
    RESEND_API_KEY: 'local-fake-mail-key',
    AUTH_EMAIL_FROM: 'help@example.test',
  }

  // Expo Go (expo-origin + exp:// Origin + Expo Web localhost + loopback callbackURL) works on local HTTP
  const expSignup = await app.request(localBase + '/api/auth/sign-up/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'expo-origin': 'exp://192.168.0.214:8081' },
    body: JSON.stringify({
      email: 'expo@example.test',
      password: 'Password123!',
      name: 'Expo User',
      callbackURL: 'http://localhost:8787/account/verified',
    }),
  }, localEnv)
  assert.equal(expSignup.status, 200, await expSignup.clone().text())

  const webSignup = await app.request(localBase + '/api/auth/sign-up/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8081' },
    body: JSON.stringify({
      email: 'web@example.test',
      password: 'Password123!',
      name: 'Web User',
      callbackURL: localBase + '/account/verified',
    }),
  }, localEnv)
  assert.equal(webSignup.status, 200, await webSignup.clone().text())

  const verified = await app.request(captured[0].text, {}, localEnv)
  assert.equal(verified.status, 302)

  const signInRes = await app.request(localBase + '/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'exp://192.168.0.214:8081' },
    body: JSON.stringify({ email: 'expo@example.test', password: 'Password123!' }),
  }, localEnv)
  assert.equal(signInRes.status, 200)
  const token = signInRes.headers.get('set-auth-token')
  assert.ok(token?.includes('.'))

  const accountRes = await app.request(localBase + '/v1/customer/account', {
    headers: { Authorization: `Bearer ${token}` },
  }, localEnv)
  assert.equal(accountRes.status, 200)
  const initialAcc = await accountRes.json()
  assert.equal(initialAcc.email, 'expo@example.test')
  assert.equal(initialAcc.profileCompleted, false)

  // Account details completion persists name, phone, and terms acceptance
  const profileRes = await app.request(localBase + '/v1/customer/profile', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: 'Expo Verified User', phone: '+91 98765 43210', termsVersion: TERMS_VERSION }),
  }, localEnv)
  assert.equal(profileRes.status, 200)
  const updatedProfile = await profileRes.json()
  assert.equal(updatedProfile.profileCompleted, true)
  assert.equal(updatedProfile.phone, '+919876543210')

  // Bearer auth on /api/auth/delete-user succeeds even if native HTTP client attaches a stale Cookie without Origin
  const deleteRes = await app.request(localBase + '/api/auth/delete-user', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      Cookie: 'better-auth.session_token=stale-native-cookie',
    },
    body: JSON.stringify({ password: 'Password123!' }),
  }, localEnv)
  assert.equal(deleteRes.status, 200)

  // Production HTTPS allows local LAN Expo Go Google OAuth callback while rejecting untrusted exp:// tunnels & web origins
  const prodBase = 'https://lastcart.example.test'
  const prodEnv = {
    ...localEnv,
    BETTER_AUTH_URL: prodBase,
    GOOGLE_CLIENT_ID: 'local-google-client-id',
    GOOGLE_CLIENT_SECRET: 'local-google-client-secret',
  }
  const expoGoogle = await app.request(prodBase + '/api/auth/sign-in/social', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'expo-origin': 'exp://192.168.0.214:8081' },
    body: JSON.stringify({ provider: 'google', callbackURL: 'exp://192.168.0.214:8081/--/welcome' }),
  }, prodEnv)
  assert.equal(expoGoogle.status, 200, await expoGoogle.clone().text())

  const blockedTunnel = await app.request(prodBase + '/api/auth/sign-up/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'exp://evil.exp.direct' },
    body: JSON.stringify({
      email: 'prod@example.test',
      password: 'Password123!',
      name: 'Prod User',
      callbackURL: prodBase + '/account/verified',
    }),
  }, prodEnv)
  assert.equal(blockedTunnel.status, 403)

  const blockedWeb = await app.request(prodBase + '/api/auth/sign-up/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8081' },
    body: JSON.stringify({
      email: 'prod2@example.test',
      password: 'Password123!',
      name: 'Prod User',
      callbackURL: prodBase + '/account/verified',
    }),
  }, prodEnv)
  assert.equal(blockedWeb.status, 403)
})

test('Firebase email auth verifies via Google Identity Toolkit, issues 30-day rolling sessions, and protects Google accounts', async t => {
  const { DB, request } = await fixture(t)
  const env = {
    BETTER_AUTH_URL: 'https://lastcart.example.test',
    BETTER_AUTH_SECRET: 'local-test-auth-secret-not-for-production',
    FIREBASE_WEB_API_KEY: 'test-firebase-key',
  }
  const caps = await request('/v1/capabilities', { overrides: env })
  assert.equal(caps.body.accounts, true)
  assert.equal(caps.body.emailAuth, true)
  assert.equal(caps.body.firebaseEmailAuth, true)
  assert.equal(caps.body.googleAuth, false)

  let verified = false
  let mailSent = []
  let deletedUid = null
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const endpoint = String(url).split('?')[0].split('/').at(-1)
    const body = JSON.parse(String(init?.body ?? '{}'))
    if (endpoint === 'accounts:signUp') {
      return Response.json({ idToken: 'fb-id-token-1', localId: 'fb-uid-1', email: body.email })
    }
    if (endpoint === 'accounts:update') {
      return Response.json({ localId: 'fb-uid-1', displayName: body.displayName })
    }
    if (endpoint === 'accounts:sendOobCode') {
      mailSent.push({ type: body.requestType, email: body.email })
      return Response.json({ email: body.email || 'user@example.test' })
    }
    if (endpoint === 'accounts:signInWithPassword') {
      return Response.json({ idToken: 'fb-id-token-2', localId: 'fb-uid-1', email: body.email })
    }
    if (endpoint === 'accounts:lookup') {
      return Response.json({
        users: [{ localId: 'fb-uid-1', email: 'fbuser@example.test', emailVerified: verified, displayName: 'FB User' }],
      })
    }
    if (endpoint === 'accounts:delete') {
      deletedUid = 'fb-uid-1'
      return Response.json({})
    }
    return new Response('not_found', { status: 404 })
  })

  // Sign up triggers verification email without granting a session
  const su = await request('/v1/auth/firebase/sign-up', {
    method: 'POST',
    payload: { email: 'fbuser@example.test', password: 'Password123!', name: 'FB User' },
    overrides: env,
  })
  assert.equal(su.status, 200)
  assert.equal(mailSent.at(-1)?.type, 'VERIFY_EMAIL')

  // Unverified sign-in returns 403 EMAIL_NOT_VERIFIED
  const preSi = await request('/v1/auth/firebase/sign-in', {
    method: 'POST',
    payload: { email: 'fbuser@example.test', password: 'Password123!' },
    overrides: env,
  })
  assert.equal(preSi.status, 403)
  assert.equal(preSi.body.error, 'EMAIL_NOT_VERIFIED')

  // Resend verification succeeds while unverified
  const resend = await request('/v1/auth/firebase/resend-verification', {
    method: 'POST',
    payload: { email: 'fbuser@example.test', password: 'Password123!' },
    overrides: env,
  })
  assert.equal(resend.status, 200)
  assert.equal(mailSent.length, 2)

  // Verify user -> sign in returns fb_ token valid for account endpoints
  verified = true
  const siRaw = await app.request('http://localhost/v1/auth/firebase/sign-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'fbuser@example.test', password: 'Password123!' }),
  }, { DB, ...env })
  assert.equal(siRaw.status, 200)
  const token = siRaw.headers.get('set-auth-token')
  assert.ok(token?.startsWith('fb_'))

  const acc = await request('/v1/customer/account', { token, overrides: env })
  assert.equal(acc.status, 200)
  assert.equal(acc.body.email, 'fbuser@example.test')

  // Password reset sends PASSWORD_RESET email
  const reset = await request('/v1/auth/firebase/reset-password', {
    method: 'POST',
    payload: { email: 'fbuser@example.test' },
    overrides: env,
  })
  assert.equal(reset.status, 200)
  assert.equal(mailSent.at(-1)?.type, 'PASSWORD_RESET')

  // Sign out invalidates the token
  assert.equal((await request('/v1/auth/firebase/sign-out', { method: 'POST', token, overrides: env })).status, 200)
  assert.equal((await request('/v1/customer/account', { token, overrides: env })).status, 401)

  // Fresh sign-in + delete-user deletes both Firebase and D1 records
  const si2 = await app.request('http://localhost/v1/auth/firebase/sign-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'fbuser@example.test', password: 'Password123!' }),
  }, { DB, ...env })
  const token2 = si2.headers.get('set-auth-token')
  const del = await request('/v1/auth/firebase/delete-user', {
    method: 'POST',
    token: token2,
    payload: { password: 'Password123!' },
    overrides: env,
  })
  assert.equal(del.status, 200)
  assert.equal(deletedUid, 'fb-uid-1')
  assert.equal((await request('/v1/customer/account', { token: token2, overrides: env })).status, 401)

  // Existing Google account rejects Firebase password signup
  const now = Date.now()
  await DB.batch([
    DB.prepare("INSERT INTO auth_user VALUES('g1','Google User','googleonly@example.test',1,NULL,?,?)").bind(now, now),
    DB.prepare("INSERT INTO auth_account(id,account_id,provider_id,user_id,created_at,updated_at) VALUES('ga1','sub1','google','g1',?,?)").bind(now, now),
  ])
  const conflict = await request('/v1/auth/firebase/sign-up', {
    method: 'POST',
    payload: { email: 'googleonly@example.test', password: 'Password123!', name: 'Hijack' },
    overrides: env,
  })
  assert.equal(conflict.status, 409)
  assert.equal(conflict.body.error, 'account_not_linked')
})

test('resolveShopLocation uses PIN fallback and explicit India coordinates while keeping locateShopAddress strict', async () => {
  const baseAddress = {
    shopNumber: 'Shop 4',
    street: 'Parsik Nagar Road',
    area: 'Kalwa',
    city: 'Thane',
    state: 'Maharashtra',
    district: 'Thane',
    pin: '400605',
  }

  // Explicit India pin drop returns immediately without needing Photon street match
  const pinned = await resolveShopLocation(
    { ...baseAddress, latitude: 19.2014, longitude: 72.9922 },
    {},
    async () => new Response('[]', { status: 200 }),
  )
  assert.deepEqual(pinned, { latitude: 19.2014, longitude: 72.9922, source: 'pin_drop' })

  // Outside India coordinates are rejected and strict locateShopAddress stays unchanged
  const outside = await resolveShopLocation(
    { ...baseAddress, latitude: 51.5072, longitude: -0.1276 },
    {},
    async () => Response.json({ features: [] }),
  )
  assert.equal(outside, null)
  assert.equal(await locateShopAddress(baseAddress, {}, async () => Response.json({ features: [] })), null)

  // 400605 PIN lookup fallback via India Post + Photon finds approximate coordinates
  const byPin = await resolveShopLocation(baseAddress, {}, async url => {
    const href = String(url)
    if (href.includes('postalpincode.in/pincode/400605')) {
      return Response.json([{
        Status: 'Success',
        PostOffice: [
          { Name: 'Kalwa', Block: 'Thane', District: 'Thane', State: 'Maharashtra' },
          { Name: 'Parsik Nagar', Block: 'Thane', District: 'Thane', State: 'Maharashtra' },
        ],
      }])
    }
    if (href.includes('400605') && href.includes('photon')) {
      return Response.json({
        features: [{
          geometry: { coordinates: [72.9922, 19.2014] },
          properties: { countrycode: 'IN', postcode: '400605', state: 'Maharashtra', county: 'Thane', city: 'Thane' },
        }],
      })
    }
    return Response.json({ features: [] })
  })
  assert.deepEqual(byPin, { latitude: 19.2014, longitude: 72.9922, source: 'pincode' })
})

test('GET /v1/pincode/:pin validates format and resolves Indian postal details', async t => {
  const { request } = await fixture(t)

  const invalid = await request('/v1/pincode/12ab')
  assert.equal(invalid.status, 400)
  assert.equal(invalid.body.error, 'invalid_shop_pin')

  t.mock.method(globalThis, 'fetch', async url => {
    const href = String(url)
    if (href.includes('postalpincode.in/pincode/400605')) {
      return Response.json([{
        Status: 'Success',
        PostOffice: [
          { Name: 'Kalwa S.O', Block: 'Thane', District: 'Thane', State: 'Maharashtra' },
          { Name: 'Parsik Nagar B.O', Block: 'Thane', District: 'Thane', State: 'Maharashtra' },
        ],
      }])
    }
    if (href.includes('postalpincode.in/pincode/999999')) {
      return Response.json([{ Status: 'Error', PostOffice: null }])
    }
    if (href.includes('photon') && href.includes('400605')) {
      return Response.json({
        features: [{
          geometry: { coordinates: [72.9922, 19.2014] },
          properties: { countrycode: 'IN', postcode: '400605', state: 'Maharashtra', county: 'Thane', city: 'Thane' },
        }],
      })
    }
    return Response.json({ features: [] })
  })

  const found = await request('/v1/pincode/400605')
  assert.equal(found.status, 200)
  assert.equal(found.body.pin, '400605')
  assert.equal(found.body.state, 'Maharashtra')
  assert.equal(found.body.district, 'Thane')
  assert.equal(found.body.latitude, 19.2014)
  assert.equal(found.body.longitude, 72.9922)
  assert.ok(Array.isArray(found.body.areas) && found.body.areas.includes('Kalwa'))

  const missing = await request('/v1/pincode/999999')
  assert.equal(missing.status, 404)
  assert.equal(missing.body.error, 'pincode_not_found')
})

test('merchant application stores coordinates and returns address prefill fields', async t => {
  const { DB, request } = await fixture(t)
  const env = {
    BETTER_AUTH_URL: 'https://lastcart.example.test',
    BETTER_AUTH_SECRET: 'local-test-auth-secret-not-for-production',
    FIREBASE_WEB_API_KEY: 'test-firebase-key',
  }
  t.mock.method(globalThis, 'fetch', async url => {
    const endpoint = String(url).split('?')[0].split('/').at(-1)
    if (endpoint === 'accounts:signUp' || endpoint === 'accounts:signInWithPassword') {
      return Response.json({ idToken: 'fb-shop-tok', localId: 'fb-shop-uid', email: 'shop@example.test' })
    }
    if (endpoint === 'accounts:lookup') {
      return Response.json({ users: [{ localId: 'fb-shop-uid', email: 'shop@example.test', emailVerified: true, displayName: 'Parsik Bakery' }] })
    }
    return Response.json({ features: [] })
  })

  const siRaw = await app.request('http://localhost/v1/auth/firebase/sign-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'shop@example.test', password: 'password123' }),
  }, { DB, ...env })
  assert.equal(siRaw.status, 200)
  const token = siRaw.headers.get('set-auth-token')

  const create = await request('/v1/customer/merchant-application', {
    method: 'POST',
    token,
    overrides: env,
    payload: {
      name: 'Parsik Fresh Oven',
      phone: '+91 98200 12345',
      shopNumber: 'G-12',
      street: '90 Feet Road',
      area: 'Parsik Nagar',
      city: 'Thane',
      state: 'Maharashtra',
      district: 'Thane',
      pin: '400605',
      latitude: 19.2014,
      longitude: 72.9922,
      termsVersion: TERMS_VERSION,
    },
  })
  assert.equal(create.status, 201)
  assert.equal(create.body.locationMatched, true)

  const list = await request('/v1/customer/merchant-application', { token, overrides: env })
  assert.equal(list.status, 200)
  assert.equal(list.body.items.length, 1)
  assert.equal(list.body.items[0].address.pin, '400605')
  assert.equal(list.body.items[0].address.area, 'Parsik Nagar')
  assert.equal(list.body.items[0].latitude, 19.2014)
  assert.equal(list.body.items[0].longitude, 72.9922)
})

test('optional Radar location match still allows listing, delivery address navigation, and opted-in contact on deals and orders', async t => {
  const { DB, request, guest } = await fixture(t)
  const env = {
    DB,
    ALLOW_TEST_RESERVATIONS: '1',
    PICKUP_SECRET: pickupSecret,
    BETTER_AUTH_URL: 'https://lastcart.example.test',
    BETTER_AUTH_SECRET: 'local-test-auth-secret-not-for-production',
    FIREBASE_WEB_API_KEY: 'test-firebase-key',
  }

  // PIN-to-area fallback in resolveShopLocation works even without a postcode tag in Photon
  const fallbackPoint = await resolveShopLocation({
    shopNumber: 'Home Kitchen',
    street: '90 Feet Road',
    area: 'Parsik Nagar',
    city: 'Thane',
    state: 'Maharashtra',
    district: 'Thane',
    pin: '400605',
  }, {}, async url => {
    const href = String(url)
    if (href.includes('postalpincode.in/pincode/400605')) {
      return Response.json([{
        Status: 'Success',
        PostOffice: [{ Name: 'Kalwa S.O', Block: 'Thane', District: 'Thane', State: 'Maharashtra' }],
      }])
    }
    if (href.includes('photon') && href.includes('Kalwa')) {
      return Response.json({
        features: [{
          geometry: { coordinates: [73.001, 19.201] },
          properties: { countrycode: 'IN', state: 'Maharashtra', name: 'Kalwa' },
        }],
      })
    }
    return Response.json({ features: [] })
  })
  assert.deepEqual(fallbackPoint, { latitude: 19.201, longitude: 73.001, source: 'pincode' })

  // Delivery / home-kitchen shop where map match fails can still be created and list items
  t.mock.method(globalThis, 'fetch', async url => {
    const endpoint = String(url).split('?')[0].split('/').at(-1)
    if (endpoint === 'accounts:signUp' || endpoint === 'accounts:signInWithPassword') {
      return Response.json({ idToken: 'fb-deliv-tok', localId: 'fb-deliv-uid', email: 'delivery@example.test' })
    }
    if (endpoint === 'accounts:lookup') {
      return Response.json({ users: [{ localId: 'fb-deliv-uid', email: 'delivery@example.test', emailVerified: true, displayName: 'Home Kitchen' }] })
    }
    return Response.json({ features: [] })
  })

  const siRaw = await app.request('http://localhost/v1/auth/firebase/sign-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'delivery@example.test', password: 'password123' }),
  }, env)
  const token = siRaw.headers.get('set-auth-token')

  const create = await request('/v1/customer/merchant-application', {
    method: 'POST',
    token,
    overrides: env,
    payload: {
      name: 'Kalwa Tiffins',
      phone: '+91 98201 55566',
      shopNumber: 'Flat 302',
      street: 'Parsik Hill Rd',
      area: 'Thane West',
      city: 'Thane',
      state: 'Maharashtra',
      district: 'Thane',
      pin: '400605',
      termsVersion: TERMS_VERSION,
    },
  })
  assert.equal(create.status, 201)
  assert.equal(create.body.locationMatched, false)

  const shopId = create.body.shopId
  const now = Date.now()
  const batchRes = await app.request(`http://localhost/v1/merchant/batches`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': shopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Homemade Chapati Box',
      brand: 'Kalwa Tiffins',
      category: 'Other',
      dietary: ['pure_veg'],
      dateType: 'Use by',
      dateAt: now + 5 * 3_600_000,
      pickupUntil: now + 3 * 3_600_000,
      pricePaise: 5000,
      originalPaise: 10000,
      stock: 4,
      showContact: true,
      termsVersion: TERMS_VERSION,
    }),
  }, env)
  assert.equal(batchRes.status, 201)
  const { id: batchId } = await batchRes.json()
  await DB.prepare("UPDATE batches SET moderation_status='approved' WHERE id=?").bind(batchId).run()

  // Unpinned shop is NOT on Radar map, but IS visible in locality Explore with typed address & phone
  const radar = await request('/v1/shops/nearby', {
    method: 'POST',
    payload: { latitude: 19.2183, longitude: 72.9781, radius: 25 },
  })
  assert.equal(radar.status, 200)
  assert.ok(radar.body.items.every(shop => shop.id !== shopId))

  const deals = await request(`/v1/deals?locality=${encodeURIComponent('Thane West')}&q=${encodeURIComponent('Homemade Chapati')}`)
  const listed = deals.body.items.find(item => item.id === batchId)
  assert.ok(listed)
  assert.equal(listed.distance, 0)
  assert.ok(listed.shopAddress?.includes('Flat 302'))
  assert.equal(listed.shopPhone, '+919820155566')

  // Reservation returns shopAddress and opted-in shopPhone cleanly
  const shopper = await guest()
  const reserved = await app.request('http://localhost/v1/reservations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${shopper}`, 'Idempotency-Key': 'deliv-order-1', 'Content-Type': 'application/json' },
    body: JSON.stringify({ shopId, items: [{ batchId, quantity: 1 }] }),
  }, env)
  assert.equal(reserved.status, 201)
  const order = await reserved.json()
  assert.ok(order.shopAddress?.includes('Flat 302'))
  assert.equal(order.shopPhone, '+919820155566')

  // GET /v1/merchant/location returns previously saved address for editing, and PATCH updates cleanly
  const fetchedLoc = await app.request('http://localhost/v1/merchant/location', {
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': shopId },
  }, env)
  assert.equal(fetchedLoc.status, 200)
  const fetchedBody = await fetchedLoc.json()
  assert.equal(fetchedBody.address.street, 'Parsik Hill Rd')
  assert.equal(fetchedBody.address.pin, '400605')

  const patched = await app.request('http://localhost/v1/merchant/location', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': shopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...fetchedBody.address,
      shopNumber: 'Flat 405',
      latitude: 19.205,
      longitude: 73.005,
    }),
  }, env)
  assert.equal(patched.status, 200)
  const patchedBody = await patched.json()
  assert.equal(patchedBody.locationMatched, true)
  assert.equal(patchedBody.address.shopNumber, 'Flat 405')
  assert.equal(patchedBody.latitude, 19.205)

  // Brand is optional on listings (omitted or empty)
  const noBrandRes = await app.request('http://localhost/v1/merchant/batches', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': shopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Fresh Millet Bhakri',
      category: 'Bakery',
      dietary: ['pure_veg'],
      dateType: 'Use by',
      dateAt: now + 6 * 3_600_000,
      pickupUntil: now + 4 * 3_600_000,
      pricePaise: 4000,
      originalPaise: 6000,
      stock: 5,
      termsVersion: TERMS_VERSION,
    }),
  }, env)
  assert.equal(noBrandRes.status, 201)
})

test('shop timings: IST open/closed evaluation, merchant timings update, location preservation, and discovery propagation', async t => {
  // 1. Daytime IST hours: 09:00 - 21:30
  const middayIst = Date.parse('2026-12-25T14:00:00+05:30')
  const lateNightIst = Date.parse('2026-12-25T22:15:00+05:30')
  assert.deepEqual(shopOpenState('09:00', '21:30', middayIst), { isOpen: true, openTime: '09:00', closeTime: '21:30' })
  assert.deepEqual(shopOpenState('09:00', '21:30', lateNightIst), { isOpen: false, openTime: '09:00', closeTime: '21:30' })

  // 2. Overnight IST hours: 20:00 - 02:00
  const lateEveningIst = Date.parse('2026-12-25T23:30:00+05:30')
  const postMidnightIst = Date.parse('2026-12-26T01:15:00+05:30')
  assert.equal(shopOpenState('20:00', '02:00', lateEveningIst)?.isOpen, true)
  assert.equal(shopOpenState('20:00', '02:00', postMidnightIst)?.isOpen, true)
  assert.equal(shopOpenState('20:00', '02:00', middayIst)?.isOpen, false)
  assert.equal(shopOpenState('25:00', '21:00', middayIst), null)

  // 3. API end-to-end timings registration, PATCH /v1/merchant/timings, and propagation
  const { DB, request, guest } = await fixture(t)
  const env = {
    DB,
    ALLOW_TEST_RESERVATIONS: '1',
    PICKUP_SECRET: pickupSecret,
    BETTER_AUTH_URL: 'https://lastcart.example.test',
    BETTER_AUTH_SECRET: 'local-test-auth-secret-not-for-production',
    FIREBASE_WEB_API_KEY: 'test-firebase-key',
  }
  t.mock.method(globalThis, 'fetch', async url => {
    const endpoint = String(url).split('?')[0].split('/').at(-1)
    if (endpoint === 'accounts:signInWithPassword') {
      return Response.json({ idToken: 'fb-timings-tok', localId: 'fb-timings-uid', email: 'timings@example.test' })
    }
    if (endpoint === 'accounts:lookup') {
      return Response.json({ users: [{ localId: 'fb-timings-uid', email: 'timings@example.test', emailVerified: true, displayName: 'Timings Bakery' }] })
    }
    return Response.json({ features: [] })
  })

  const siRaw = await app.request('http://localhost/v1/auth/firebase/sign-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'timings@example.test', password: 'password123' }),
  }, env)
  const token = siRaw.headers.get('set-auth-token')

  const create = await request('/v1/customer/merchant-application', {
    method: 'POST',
    token,
    overrides: env,
    payload: {
      name: 'Timings Bakery',
      phone: '+91 98201 99988',
      shopNumber: 'Shop 9',
      street: 'Pokhran Rd 2',
      area: 'Thane West',
      city: 'Thane',
      state: 'Maharashtra',
      district: 'Thane',
      pin: '400601',
      latitude: 19.2183,
      longitude: 72.9781,
      openTime: '08:30',
      closeTime: '21:30',
      termsVersion: TERMS_VERSION,
    },
  })
  assert.equal(create.status, 201)
  const shopId = create.body.shopId
  assert.equal(create.body.address.openTime, '08:30')
  assert.equal(create.body.address.closeTime, '21:30')

  const apps = await request('/v1/customer/merchant-application', { token, overrides: env })
  assert.equal(apps.status, 200)
  assert.equal(apps.body.items[0].address.openTime, '08:30')
  assert.equal(apps.body.items[0].address.closeTime, '21:30')

  // Reject invalid clock format on PATCH /v1/merchant/timings
  const badPatch = await app.request('http://localhost/v1/merchant/timings', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': shopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ openTime: '25:00', closeTime: '21:30' }),
  }, env)
  assert.equal(badPatch.status, 400)

  // Valid update via PATCH /v1/merchant/timings
  const goodPatch = await app.request('http://localhost/v1/merchant/timings', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': shopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ openTime: '09:00', closeTime: '22:00' }),
  }, env)
  assert.equal(goodPatch.status, 200)
  assert.deepEqual(await goodPatch.json(), { openTime: '09:00', closeTime: '22:00' })

  // PATCH /v1/merchant/location without openTime/closeTime preserves existing timings
  const locPatch = await app.request('http://localhost/v1/merchant/location', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': shopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      shopNumber: 'Shop 9A',
      street: 'Pokhran Rd 2',
      area: 'Thane West',
      city: 'Thane',
      state: 'Maharashtra',
      district: 'Thane',
      pin: '400601',
      latitude: 19.2183,
      longitude: 72.9781,
    }),
  }, env)
  assert.equal(locPatch.status, 200)
  const locBody = await locPatch.json()
  assert.equal(locBody.address.openTime, '09:00')
  assert.equal(locBody.address.closeTime, '22:00')

  // Create + approve batch, verify timings appear on /v1/deals, /v1/shops/nearby, /v1/shops/:id/summary & /v1/reservations
  const now = Date.now()
  const batchRes = await app.request('http://localhost/v1/merchant/batches', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': shopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Multigrain Loaf',
      category: 'Bakery',
      dietary: ['pure_veg'],
      dateType: 'Best before',
      dateAt: now + 8 * 3_600_000,
      pickupUntil: now + 8 * 3_600_000,
      pricePaise: 5000,
      originalPaise: 10000,
      stock: 3,
      showContact: true,
      termsVersion: TERMS_VERSION,
    }),
  }, env)
  assert.equal(batchRes.status, 201)
  const { id: batchId } = await batchRes.json()
  await DB.prepare("UPDATE batches SET moderation_status='approved' WHERE id=?").bind(batchId).run()

  const deals = await request(`/v1/deals?locality=${encodeURIComponent('Thane West')}&q=${encodeURIComponent('Multigrain Loaf')}`)
  const deal = deals.body.items.find(item => item.id === batchId)
  assert.equal(deal.shopOpenTime, '09:00')
  assert.equal(deal.shopCloseTime, '22:00')

  const nearby = await request('/v1/shops/nearby', {
    method: 'POST',
    payload: { latitude: 19.2183, longitude: 72.9781, radius: 10 },
  })
  const nearbyShop = nearby.body.items.find(s => s.id === shopId)
  assert.equal(nearbyShop.openTime, '09:00')
  assert.equal(nearbyShop.closeTime, '22:00')

  const summary = await request(`/v1/shops/${encodeURIComponent(shopId)}`)
  assert.equal(summary.status, 200)
  assert.equal(summary.body.openTime, '09:00')
  assert.equal(summary.body.closeTime, '22:00')

  const shopper = await guest()
  const resv = await app.request('http://localhost/v1/reservations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${shopper}`, 'Idempotency-Key': 'timings-order-1', 'Content-Type': 'application/json' },
    body: JSON.stringify({ shopId, items: [{ batchId, quantity: 1 }] }),
  }, env)
  assert.equal(resv.status, 201)
  const order = await resv.json()
  assert.equal(order.shopOpenTime, '09:00')
  assert.equal(order.shopCloseTime, '22:00')
})

test('fast system safety review flags firearms and intoxicatives without burning credits and allows culinary foods', async t => {
  const { request } = await fixture(t)
  const now = Date.now()
  const list = body => request('/v1/merchant/batches', {
    method: 'POST',
    token: merchantKey,
    payload: {
      brand: '',
      category: 'Pantry',
      dietary: ['pure_veg'],
      dateType: 'Best before',
      dateAt: now + 7_200_000,
      pickupUntil: now + 7_200_000,
      pricePaise: 5000,
      originalPaise: 10000,
      stock: 3,
      termsVersion: TERMS_VERSION,
      ...body,
    },
  })

  for (const name of ['9mm Pistol', 'Shotgun ammo box', 'G u n holster']) {
    const res = await list({ name })
    assert.equal(res.status, 422)
    assert.equal(res.body.error, 'prohibited_listing')
    assert.equal(res.body.category, 'firearms')
  }

  for (const name of ['Craft Beer 6-pack', 'Desi Daru', 'Bhang Lassi', 'Old Monk Rum', 'Hookah Mint']) {
    const res = await list({ name })
    assert.equal(res.status, 422)
    assert.equal(res.body.error, 'prohibited_listing')
    assert.equal(res.body.category, 'intoxicatives')
  }

  // Flagged listings consume 0 free listing credits (still 3 remaining)
  const billingBefore = await request('/v1/merchant/billing', { token: merchantKey })
  assert.equal(billingBefore.body.freeRemaining, 3)

  // Culinary lookalikes pass fast system safety review immediately
  for (const safeName of ['Apple Cider Vinegar', 'Crisp Hash Browns', 'Pistachio Kulfi']) {
    const res = await list({ name: safeName })
    assert.equal(res.status, 201)
    assert.equal(res.body.moderationStatus, 'approved')
  }

  const deals = await request('/v1/deals?locality=Thane%20West&q=Apple%20Cider')
  assert.equal(deals.body.items[0].name, 'Apple Cider Vinegar')
})

test('hub Explore discovery includes nearby pinned suburbs (Kalwa) and same-city unpinned shops within Thane West', async t => {
  const { DB, request } = await fixture(t)
  const now = Date.now()
  await DB.batch([
    DB.prepare('INSERT INTO users VALUES(?,?)').bind('u1', now),
    DB.prepare('INSERT INTO users VALUES(?,?)').bind('u2', now),
    DB.prepare('INSERT INTO shops VALUES(?,?,?,?,?,1)').bind('kalwa-pin', 'Kalwa Fresh', 'Kalwa', 19.192343, 72.986771),
    DB.prepare("INSERT INTO merchant_applications(id,user_id,shop_id,email,phone,license_number,status,created_at,address_json) VALUES('ka-app','u1','kalwa-pin','k@example.test','+919820011122','','approved',?,'{\"city\":\"Thane\"}')").bind(now),
    DB.prepare("INSERT INTO products VALUES('ka-p','Lychee','','Produce','fruit')"),
    DB.prepare("INSERT INTO batches(id,product_id,shop_id,price_paise,original_paise,stock,date_type,date_at,pickup_until,moderation_status) VALUES('ka-b','ka-p','kalwa-pin',8500,10000,4,'Use by',?,?,'approved')").bind(now + 7_200_000, now + 7_200_000),
    DB.prepare('INSERT INTO batch_search VALUES(?,?,?,?,?,?)').bind('ka-b', 'Lychee', '', 'Produce', 'Kalwa Fresh', 'Kalwa'),

    DB.prepare('INSERT INTO shops VALUES(?,?,?,?,?,1)').bind('kalwa-deliv', 'Kalwa Delivery', 'Kalwa', 0, 0),
    DB.prepare("INSERT INTO merchant_applications(id,user_id,shop_id,email,phone,license_number,status,created_at,address_json) VALUES('kd-app','u2','kalwa-deliv','kd@example.test','+919820011133','','approved',?,'{\"city\":\"Thane\"}')").bind(now),
    DB.prepare("INSERT INTO products VALUES('kd-p','Mango Box','','Produce','fruit')"),
    DB.prepare("INSERT INTO batches(id,product_id,shop_id,price_paise,original_paise,stock,date_type,date_at,pickup_until,moderation_status) VALUES('kd-b','kd-p','kalwa-deliv',12000,20000,2,'Use by',?,?,'approved')").bind(now + 7_200_000, now + 7_200_000),
    DB.prepare('INSERT INTO batch_search VALUES(?,?,?,?,?,?)').bind('kd-b', 'Mango Box', '', 'Produce', 'Kalwa Delivery', 'Kalwa'),
  ])

  const defaultExplore = await request('/v1/deals?locality=Thane%20West&radius=3')
  assert.equal(defaultExplore.status, 200)
  const ids = defaultExplore.body.items.map(i => i.id)
  assert.ok(ids.includes('ka-b'), 'pinned Kalwa shop within 3 km appears in Thane West')
  assert.ok(ids.includes('kd-b'), 'unpinned Thane city delivery shop appears in Thane West')
  assert.ok(!ids.includes('local-7'), 'distant Mumbai shop remains excluded')

  // Unpinned shop still excluded from Navi Mumbai hub
  const naviExplore = await request('/v1/deals?locality=Navi%20Mumbai&radius=10')
  assert.ok(!naviExplore.body.items.some(i => i.id === 'kd-b'))
})

test('GET /v1/deals/:id/related returns store items and name-matched similar fruits for Lychee with open-source AI fallback', async t => {
  const { request } = await fixture(t)
  const now = Date.now()
  const fruitRes = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Fresh Lychee', brand: '', category: 'Other', dietary: ['pure_veg'], pricePaise: 8000, originalPaise: 15000,
      stock: 5, dateType: 'Use by', pickupUntil: now + 3_600_000, dateAt: now + 86_400_000, termsVersion: '2026-12-09',
    },
  })
  assert.equal(fruitRes.status, 201)
  const mangoRes = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Alphonso Mango Box', brand: '', category: 'Produce', dietary: ['pure_veg'], pricePaise: 10000, originalPaise: 20000,
      stock: 4, dateType: 'Use by', pickupUntil: now + 3_600_000, dateAt: now + 86_400_000, termsVersion: '2026-12-09',
    },
  })
  assert.equal(mangoRes.status, 201)

  const related = await request(`/v1/deals/${fruitRes.body.id}/related`)
  assert.equal(related.status, 200)
  assert.ok(related.body.moreFromStore.some(item => item.id === mangoRes.body.id))
  const similarNames = related.body.similarItems.map(item => item.name)
  assert.ok(similarNames.some(name => /Mango|Strawberry/i.test(name)), `expected fruit matches, got: ${similarNames.join(', ')}`)
  assert.ok(!similarNames.some(name => /Sourdough|milk/i.test(name)), `unexpected bread/milk match in fruit list: ${similarNames.join(', ')}`)

  const aiRelated = await request(`/v1/deals/${fruitRes.body.id}/related`, {
    overrides: {
      AI: {
        run: async (_model, { text }) => ({
          data: text.map(s => (/lychee|mango|strawberry/i.test(s) ? [0.9, 0.1, 0] : [0.05, 0.2, 0.95])),
        }),
      },
    },
  })
  assert.equal(aiRelated.status, 200)
  assert.match(aiRelated.body.engine, /cloudflare-workers-ai|open-source-ai-cached/)
  assert.ok(aiRelated.body.similarItems.some(item => /Mango|Strawberry/i.test(item.name)))
})

test('QR pickup redemption returns updated remaining inventory without double decrement', async t => {
  const { request, guest, reserve, stock } = await fixture(t)
  const now = Date.now()
  const created = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Lychee Box', brand: '', category: 'Produce', dietary: ['pure_veg'], pricePaise: 8500, originalPaise: 10000,
      stock: 4, dateType: 'Use by', pickupUntil: now + 3_600_000, dateAt: now + 86_400_000, termsVersion: '2026-12-09',
    },
  })
  assert.equal(created.status, 201)
  const batchId = created.body.id
  assert.equal(await stock(batchId), 4)

  const buyer = await guest()
  const order1 = await reserve(buyer, 'qr-inv-1', [{ batchId, quantity: 1 }])
  assert.equal(order1.status, 201)
  assert.equal(await stock(batchId), 3)

  const redeemed1 = await request('/v1/merchant/pickups/redeem', {
    method: 'POST', token: merchantKey, payload: { code: order1.body.pickupCode },
  })
  assert.equal(redeemed1.status, 200)
  assert.equal(redeemed1.body.status, 'collected')
  assert.deepEqual(redeemed1.body.items, [{
    batchId, name: 'Lychee Box', quantity: 1, remainingStock: 3,
  }])
  assert.equal(await stock(batchId), 3)

  const merchantList = await request('/v1/merchant/batches', { token: merchantKey })
  assert.equal(merchantList.status, 200)
  assert.equal(merchantList.body.items.find(item => item.id === batchId)?.stock, 3)

  // Redeem remaining 3 units via QR code -> stock hits 0 and disappears from shopper catalog
  const order2 = await reserve(buyer, 'qr-inv-2', [{ batchId, quantity: 3 }])
  assert.equal(order2.status, 201)
  const redeemed2 = await request('/v1/merchant/pickups/redeem', {
    method: 'POST', token: merchantKey, payload: { code: order2.body.pickupCode },
  })
  assert.equal(redeemed2.status, 200)
  assert.deepEqual(redeemed2.body.items, [{
    batchId, name: 'Lychee Box', quantity: 3, remainingStock: 0,
  }])
  assert.equal(await stock(batchId), 0)
  const dealsAfter = await request('/v1/deals?locality=Thane%20West&q=Lychee')
  assert.equal(dealsAfter.body.items.some(item => item.id === batchId), false)
})

test('resolveShopLocation prioritizes explicit GPS pin_drop and falls back to Nominatim when Photon misses', async () => {
  const explicit = await resolveShopLocation({
    shopNumber: '12',
    street: 'Unknown Lane',
    city: 'Pune',
    state: 'Maharashtra',
    district: 'Pune',
    pin: '411001',
    latitude: 18.5329,
    longitude: 73.8798,
  }, {}, async () => { throw new Error('network_should_not_be_called') })
  assert.deepEqual(explicit, { latitude: 18.5329, longitude: 73.8798, source: 'pin_drop' })

  const viaNominatim = await resolveShopLocation({
    shopNumber: '7',
    street: 'MG Road',
    area: 'Camp',
    city: 'Pune',
    state: 'Maharashtra',
    district: 'Pune',
    pin: '411001',
  }, {}, async url => {
    const href = String(url)
    if (href.includes('nominatim.openstreetmap.org') && href.includes('411001')) {
      return Response.json([{
        lat: '18.532987',
        lon: '73.879864',
        address: { state: 'Maharashtra', state_district: 'Pune', postcode: '411001' },
      }])
    }
    if (href.includes('postalpincode.in/pincode/411001')) {
      return Response.json([{
        Status: 'Success',
        PostOffice: [{ Name: 'C D A (O) S.O', Block: 'Pune', District: 'Pune', State: 'Maharashtra' }],
      }])
    }
    return Response.json({ features: [] })
  })
  assert.deepEqual(viaNominatim, { latitude: 18.532987, longitude: 73.879864, source: 'pincode' })
})

test('shopkeeper Show on Radar toggle hides and restores shop on Radar while preserving Explore deals', async t => {
  const { DB, request } = await fixture(t)
  const env = {
    DB,
    ALLOW_TEST_RESERVATIONS: '1',
    PICKUP_SECRET: pickupSecret,
    BETTER_AUTH_URL: 'https://lastcart.example.test',
    BETTER_AUTH_SECRET: 'local-test-auth-secret-not-for-production',
    FIREBASE_WEB_API_KEY: 'test-firebase-key',
  }
  t.mock.method(globalThis, 'fetch', async url => {
    const endpoint = String(url).split('?')[0].split('/').at(-1)
    if (endpoint === 'accounts:signUp' || endpoint === 'accounts:signInWithPassword') {
      return Response.json({ idToken: 'fb-radar-tok', localId: 'fb-radar-uid', email: 'radar-toggle@example.test' })
    }
    if (endpoint === 'accounts:lookup') {
      return Response.json({ users: [{ localId: 'fb-radar-uid', email: 'radar-toggle@example.test', emailVerified: true, displayName: 'Radar Shop' }] })
    }
    return Response.json({ features: [] })
  })

  const siRaw = await app.request('http://localhost/v1/auth/firebase/sign-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'radar-toggle@example.test', password: 'password123' }),
  }, env)
  const token = siRaw.headers.get('set-auth-token')

  const createdShop = await request('/v1/customer/merchant-application', {
    method: 'POST',
    token,
    overrides: env,
    payload: {
      name: 'Toggle Test Shop',
      phone: '+91 98200 77889',
      shopNumber: 'A-1',
      street: 'Station Road',
      area: 'Thane West',
      city: 'Thane',
      state: 'Maharashtra',
      district: 'Thane',
      pin: '400605',
      latitude: 19.2183,
      longitude: 72.9781,
      termsVersion: TERMS_VERSION,
    },
  })
  assert.equal(createdShop.status, 201)
  const createdShopId = createdShop.body.shopId

  const now = Date.now()
  const listed = await app.request('http://localhost/v1/merchant/batches', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': createdShopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Radar Toggle Loaf',
      category: 'Bakery',
      dietary: ['pure_veg'],
      dateType: 'Use by',
      dateAt: now + 6 * 3_600_000,
      pickupUntil: now + 4 * 3_600_000,
      pricePaise: 5000,
      originalPaise: 10000,
      stock: 3,
      termsVersion: TERMS_VERSION,
    }),
  }, env)
  assert.equal(listed.status, 201)

  const beforeToggle = await request('/v1/shops/nearby', {
    method: 'POST',
    payload: { latitude: 19.2183, longitude: 72.9781, radius: 5 },
  })
  assert.ok(beforeToggle.body.items.some(s => s.id === createdShopId))

  const hideRes = await app.request('http://localhost/v1/merchant/radar', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': createdShopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ showOnRadar: false }),
  }, env)
  assert.equal(hideRes.status, 200)
  assert.equal((await hideRes.json()).showOnRadar, false)

  const appsAfterHide = await request('/v1/customer/merchant-application', { token, overrides: env })
  assert.equal(appsAfterHide.body.items[0].showOnRadar, false)

  const radarAfterHide = await request('/v1/shops/nearby', {
    method: 'POST',
    payload: { latitude: 19.2183, longitude: 72.9781, radius: 5 },
  })
  assert.equal(radarAfterHide.body.items.some(s => s.id === createdShopId), false)

  // Explore deals still remain visible
  const exploreAfterHide = await request('/v1/deals?locality=Thane%20West&q=Radar%20Toggle')
  assert.equal(exploreAfterHide.body.items.some(d => d.shopId === createdShopId), true)

  // Editing location preserves showOnRadar: false
  const locRes = await app.request('http://localhost/v1/merchant/location', {
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': createdShopId },
  }, env)
  const locBody = await locRes.json()
  assert.equal(locBody.showOnRadar, false)
  const patchLoc = await app.request('http://localhost/v1/merchant/location', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': createdShopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...locBody.address, shopNumber: 'A-2' }),
  }, env)
  assert.equal((await patchLoc.json()).showOnRadar, false)

  const showRes = await app.request('http://localhost/v1/merchant/radar', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': createdShopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ showOnRadar: true }),
  }, env)
  assert.equal(showRes.status, 200)
  const radarAfterShow = await request('/v1/shops/nearby', {
    method: 'POST',
    payload: { latitude: 19.2183, longitude: 72.9781, radius: 5 },
  })
  assert.equal(radarAfterShow.body.items.some(s => s.id === createdShopId), true)
})

test('web billing portal binds checkout to verified profile+shop, verifies HMAC+amount, and grants exact stacked duration', async t => {
  const { DB, request } = await fixture(t)
  const { createHmac } = await import('node:crypto')
  const firebaseApiKey = 'test-firebase-key'
  const rzpKeyId = 'rzp_test_lastcart'
  const rzpSecret = 'super-secret-razorpay-key-for-tests'
  const rzpWebhookSecret = 'super-secret-razorpay-webhook-for-tests'
  const env = {
    DB,
    ALLOW_TEST_RESERVATIONS: '1',
    PICKUP_SECRET: pickupSecret,
    FIREBASE_WEB_API_KEY: firebaseApiKey,
    RAZORPAY_KEY_ID: rzpKeyId,
    RAZORPAY_KEY_SECRET: rzpSecret,
    RAZORPAY_WEBHOOK_SECRET: rzpWebhookSecret,
    BETTER_AUTH_URL: 'https://lastcart.example.test',
  }

  let orderCounter = 0
  /** @type {Record<string, any>} */
  const mockOrders = {}
  /** @type {Record<string, any>} */
  const mockPayments = {}

  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = String(url)
    if (u.includes('identitytoolkit.googleapis.com')) {
      const payload = JSON.parse(String(init.body || '{}'))
      if (u.includes(':signUp')) return Response.json({ localId: `uid-${payload.email}`, email: payload.email, idToken: `id-${payload.email}` })
      if (u.includes(':signInWithPassword')) return Response.json({ localId: `uid-${payload.email}`, email: payload.email, idToken: `id-${payload.email}` })
      if (u.includes(':lookup')) {
        const email = String(payload.idToken || '').replace(/^id-/, '')
        return Response.json({ users: [{ localId: `uid-${email}`, email, emailVerified: true, displayName: email.split('@')[0] }] })
      }
      return Response.json({})
    }
    if (u === 'https://api.razorpay.com/v1/orders') {
      const reqBody = JSON.parse(String(init.body || '{}'))
      orderCounter += 1
      const oid = `order_test_${orderCounter}`
      mockOrders[oid] = { id: oid, ...reqBody }
      return Response.json(mockOrders[oid], { status: 200 })
    }
    if (u.startsWith('https://api.razorpay.com/v1/payments/')) {
      const pid = decodeURIComponent(u.split('/').pop() || '')
      return mockPayments[pid]
        ? Response.json(mockPayments[pid], { status: 200 })
        : Response.json({ error: { description: 'not found' } }, { status: 404 })
    }
    if (u.includes('postalpincode') || u.includes('photon') || u.includes('nominatim')) {
      return Response.json([])
    }
    throw new Error(`unexpected fetch in test: ${u}`)
  })

  async function createShopFor(email, shopName, phone) {
    const su = await request('/v1/auth/firebase/sign-up', {
      method: 'POST', overrides: env,
      payload: { email, password: 'Password123!', name: email.split('@')[0], role: 'shopkeeper' },
    })
    assert.equal(su.status, 200)
    const siRaw = await app.request('https://lastcart.example.test/v1/auth/firebase/sign-in', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'Password123!' }),
    }, env)
    assert.equal(siRaw.status, 200)
    const tok = siRaw.headers.get('set-auth-token')
    assert.ok(tok?.startsWith('fb_'))
    const appRes = await request('/v1/customer/merchant-application', {
      method: 'POST', token: tok, overrides: env,
      payload: {
        name: shopName, phone, shopNumber: '12', street: 'Station Rd', area: 'Naupada',
        city: 'Thane', state: 'Maharashtra', district: 'Thane', pin: '400601', termsVersion: TERMS_VERSION,
      },
    })
    assert.equal(appRes.status, 201)
    return { token: tok, shopId: appRes.body.shopId }
  }

  const alice = await createShopFor('alice-bill@example.test', 'Alice Bakery', '9820199911')
  const bob = await createShopFor('bob-bill@example.test', 'Bob Grocers', '9820199922')

  // Bob cannot create a checkout session for Alice's shop
  const forbidden = await app.request('https://lastcart.example.test/v1/merchant/billing/checkout-session', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bob.token}`, 'X-LastCart-Shop': alice.shopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan: 'monthly' }),
  }, env)
  assert.equal(forbidden.status, 401)

  // Alice creates a Pro Monthly session (malicious javascript: returnUrl is sanitized)
  const start = await app.request('https://lastcart.example.test/v1/merchant/billing/checkout-session', {
    method: 'POST',
    headers: { Authorization: `Bearer ${alice.token}`, 'X-LastCart-Shop': alice.shopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan: 'monthly', returnUrl: 'javascript:alert(1)' }),
  }, env)
  assert.equal(start.status, 201)
  const s1 = await start.json()
  assert.equal(s1.shopId, alice.shopId)
  assert.equal(s1.ownerEmail, 'alice-bill@example.test')
  assert.equal(s1.amountPaise, 199900)
  assert.equal(s1.durationDays, 30)
  assert.equal(s1.gatewayConfigured, true)
  const token1 = new URL(s1.portalUrl).searchParams.get('session')
  assert.ok(token1)

  // Web portal renders exact profile + shop + duration and strips unsafe returnUrl
  const portalRes = await app.request(`https://lastcart.example.test/billing/portal?session=${encodeURIComponent(token1)}`, {}, env)
  assert.equal(portalRes.status, 200)
  const portalHtml = await portalRes.text()
  assert.match(portalHtml, /alice-bill@example\.test/)
  assert.match(portalHtml, /Alice Bakery/)
  assert.match(portalHtml, /30 days/)
  assert.equal(portalHtml.includes('javascript:alert'), false)

  // Forged signature rejected cleanly without granting subscription
  const pay1Id = 'pay_alice_monthly_1'
  mockPayments[pay1Id] = {
    id: pay1Id, order_id: s1.gatewayOrderId, amount: 199900, currency: 'INR', status: 'captured',
    notes: mockOrders[s1.gatewayOrderId].notes,
  }
  const badSig = await app.request('https://lastcart.example.test/billing/verify', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionToken: token1, razorpay_order_id: s1.gatewayOrderId,
      razorpay_payment_id: pay1Id, razorpay_signature: '0'.repeat(64),
    }),
  }, env)
  assert.equal(badSig.status, 403)

  // Payment with short amount rejected (422) without granting subscription
  const shortPayId = 'pay_short_amt'
  mockPayments[shortPayId] = {
    id: shortPayId, order_id: s1.gatewayOrderId, amount: 100, currency: 'INR', status: 'captured',
    notes: mockOrders[s1.gatewayOrderId].notes,
  }
  const shortSig = createHmac('sha256', rzpSecret).update(`${s1.gatewayOrderId}|${shortPayId}`).digest('hex')
  const shortVerify = await app.request('https://lastcart.example.test/billing/verify', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionToken: token1, razorpay_order_id: s1.gatewayOrderId,
      razorpay_payment_id: shortPayId, razorpay_signature: shortSig,
    }),
  }, env)
  assert.equal(shortVerify.status, 422)

  // Valid signature + exact amount grants 30 days to Alice ONLY, not Bob
  const goodSig = createHmac('sha256', rzpSecret).update(`${s1.gatewayOrderId}|${pay1Id}`).digest('hex')
  const okVerify = await app.request('https://lastcart.example.test/billing/verify', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionToken: token1, razorpay_order_id: s1.gatewayOrderId,
      razorpay_payment_id: pay1Id, razorpay_signature: goodSig,
    }),
  }, env)
  assert.equal(okVerify.status, 200)
  const okBody = await okVerify.json()
  assert.equal(okBody.shopId, alice.shopId)
  assert.equal(okBody.alreadyPaid, false)

  const aliceBilling1 = await (await app.request('https://lastcart.example.test/v1/merchant/billing', {
    headers: { Authorization: `Bearer ${alice.token}`, 'X-LastCart-Shop': alice.shopId },
  }, env)).json()
  const bobBilling1 = await (await app.request('https://lastcart.example.test/v1/merchant/billing', {
    headers: { Authorization: `Bearer ${bob.token}`, 'X-LastCart-Shop': bob.shopId },
  }, env)).json()
  assert.equal(aliceBilling1.pro, true)
  assert.equal(aliceBilling1.activePlan, 'monthly')
  assert.equal(aliceBilling1.checkoutAvailable, true)
  const daysLeft1 = (aliceBilling1.activeUntil - Date.now()) / 86_400_000
  assert.ok(daysLeft1 > 29.9 && daysLeft1 < 30.1, `expected ~30 days, got ${daysLeft1}`)
  assert.equal(bobBilling1.pro, false)
  assert.equal(bobBilling1.activePlan, null)

  // Replaying verification returns alreadyPaid=true without adding extra days
  const replay = await (await app.request('https://lastcart.example.test/billing/verify', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionToken: token1, razorpay_order_id: s1.gatewayOrderId,
      razorpay_payment_id: pay1Id, razorpay_signature: goodSig,
    }),
  }, env)).json()
  assert.equal(replay.alreadyPaid, true)

  // Alice buys Yearly while still having 30 days -> webhook stacks +365 days onto existing expiry (~395 days)
  const start2 = await (await app.request('https://lastcart.example.test/v1/merchant/billing/checkout-session', {
    method: 'POST',
    headers: { Authorization: `Bearer ${alice.token}`, 'X-LastCart-Shop': alice.shopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan: 'yearly' }),
  }, env)).json()
  assert.equal(start2.durationDays, 365)
  assert.equal(start2.amountPaise, 1999900)

  const webhookPayload = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: 'pay_alice_yearly_wh', order_id: start2.gatewayOrderId, amount: 1999900, currency: 'INR', status: 'captured' } } },
  })
  assert.equal((await app.request('https://lastcart.example.test/v1/webhooks/razorpay', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': 'bad' },
    body: webhookPayload,
  }, env)).status, 401)
  const whSig = createHmac('sha256', rzpWebhookSecret).update(webhookPayload).digest('hex')
  const whRes = await app.request('https://lastcart.example.test/v1/webhooks/razorpay', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': whSig },
    body: webhookPayload,
  }, env)
  assert.equal(whRes.status, 200)

  const aliceBilling2 = await (await app.request('https://lastcart.example.test/v1/merchant/billing', {
    headers: { Authorization: `Bearer ${alice.token}`, 'X-LastCart-Shop': alice.shopId },
  }, env)).json()
  assert.equal(aliceBilling2.activePlan, 'yearly')
  const daysLeft2 = (aliceBilling2.activeUntil - Date.now()) / 86_400_000
  assert.ok(daysLeft2 > 394.9 && daysLeft2 < 395.1, `expected stacked ~395 days, got ${daysLeft2}`)
})

test('Spotify-style web billing hub authenticates via portal token, compares plans, selects upgrade, and activates on exact shop', async t => {
  const { DB, request } = await fixture(t)
  const { createHmac } = await import('node:crypto')
  const firebaseApiKey = 'test-firebase-hub-key'
  const rzpKeyId = 'rzp_test_hub'
  const rzpSecret = 'test_secret_hub_123456'
  let orderSeq = 0
  /** @type {Record<string, any>} */
  const mockOrders = {}
  /** @type {Record<string, any>} */
  const mockPayments = {}
  /** @type {Array<{ url: string, headers: any, body: any }>} */
  const sentEmails = []
  /** @type {Array<{ body: any }>} */
  const sentPushes = []
  const gmailHookUrl = 'https://script.google.com/macros/s/test-lastcart-mailer/exec'

  const env = {
    DB, ALLOW_TEST_RESERVATIONS: '1', PICKUP_SECRET: pickupSecret,
    FIREBASE_WEB_API_KEY: firebaseApiKey,
    BETTER_AUTH_URL: 'https://lastcart.example.test',
    RAZORPAY_KEY_ID: rzpKeyId, RAZORPAY_KEY_SECRET: rzpSecret,
    MAIL_WEBHOOK_URL: gmailHookUrl,
    MAIL_WEBHOOK_TOKEN: 'gmail-webhook-secret-token',
    ENABLE_PUSH: '1',
  }

  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = String(url)
    if (u === gmailHookUrl) {
      sentEmails.push({ url: u, headers: init.headers, body: JSON.parse(String(init.body || '{}')) })
      return Response.json({ status: 'success', remainingDailyQuota: 99 }, { status: 200 })
    }
    if (u === 'https://exp.host/--/api/v2/push/send') {
      const messages = JSON.parse(String(init.body || '[]'))
      sentPushes.push(...messages.map(m => ({ body: m })))
      return Response.json({ data: messages.map(() => ({ status: 'ok', id: 'ticket-bill' })) }, { status: 200 })
    }
    if (u.includes('identitytoolkit.googleapis.com')) {
      const payload = JSON.parse(String(init.body || '{}'))
      if (u.includes(':signUp')) return Response.json({ localId: `uid-${payload.email}`, email: payload.email, idToken: `id-${payload.email}` })
      if (u.includes(':signInWithPassword')) return Response.json({ localId: `uid-${payload.email}`, email: payload.email, idToken: `id-${payload.email}` })
      if (u.includes(':lookup')) {
        const email = String(payload.idToken || '').replace(/^id-/, '')
        return Response.json({ users: [{ localId: `uid-${email}`, email, emailVerified: true, displayName: email.split('@')[0] }] })
      }
      return Response.json({})
    }
    if (u === 'https://api.razorpay.com/v1/orders') {
      const req = JSON.parse(String(init.body || '{}'))
      const id = `order_hub_${++orderSeq}`
      mockOrders[id] = { id, amount: req.amount, currency: req.currency, notes: req.notes }
      return Response.json(mockOrders[id], { status: 200 })
    }
    if (u.startsWith('https://api.razorpay.com/v1/payments/')) {
      const id = decodeURIComponent(u.split('/').pop() || '')
      return mockPayments[id]
        ? Response.json(mockPayments[id], { status: 200 })
        : Response.json({ error: { description: 'not found' } }, { status: 404 })
    }
    if (u.includes('postalpincode') || u.includes('photon') || u.includes('nominatim')) return Response.json([])
    throw new Error(`unexpected fetch in test: ${u}`)
  })

  await request('/v1/auth/firebase/sign-up', {
    method: 'POST', overrides: env,
    payload: { email: 'hub@example.test', password: 'Password123!', name: 'Hub Owner', role: 'shopkeeper' },
  })
  const siRaw = await app.request('https://lastcart.example.test/v1/auth/firebase/sign-in', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'hub@example.test', password: 'Password123!' }),
  }, env)
  const token = siRaw.headers.get('set-auth-token')
  assert.ok(token?.startsWith('fb_'))
  const appRes = await request('/v1/customer/merchant-application', {
    method: 'POST', token, overrides: env,
    payload: {
      name: 'Hub Grocers', phone: '9820099999', shopNumber: '12', street: 'Station Rd', area: 'Kalwa',
      city: 'Thane', state: 'Maharashtra', district: 'Thane', pin: '400605', termsVersion: TERMS_VERSION,
    },
  })
  assert.equal(appRes.status, 201)
  const hubShopId = appRes.body.shopId

  // Register a push device token for the shopkeeper so plan purchase sends an Expo Push alert
  const regPush = await request('/v1/customer/push-device', {
    method: 'PUT', token, overrides: env,
    payload: { token: 'ExponentPushToken[hub_owner_device_01]' },
  })
  assert.equal(regPush.status, 200)

  // Public /billing landing page works without auth and points users back into the app
  const publicLanding = await app.request('https://lastcart.example.test/billing', {}, env)
  assert.equal(publicLanding.status, 200)
  const landingHtml = await publicLanding.text()
  assert.match(landingHtml, /lastcart:\/\/shopkeeper\?tab=billing/)
  assert.match(landingHtml, /PRO ANNUAL PASS/)

  // Merchant generates an authenticated Spotify-style Web Billing Portal URL
  const portalReq = await app.request('https://lastcart.example.test/v1/merchant/billing/portal-session', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': hubShopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnUrl: 'lastcart://shopkeeper?tab=billing&billing=paid' }),
  }, env)
  assert.equal(portalReq.status, 201)
  const portalSession = await portalReq.json()
  assert.equal(portalSession.shopId, hubShopId)
  assert.equal(portalSession.ownerEmail, 'hub@example.test')
  const portalToken = new URL(portalSession.portalUrl).searchParams.get('portal')
  assert.ok(portalToken)

  // Visiting /billing?portal=<token> shows shop, profile email, free tier status, and plans
  const hubRes = await app.request(portalSession.portalUrl, {}, env)
  assert.equal(hubRes.status, 200)
  const hubHtml = await hubRes.text()
  assert.match(hubHtml, /hub@example\.test/)
  assert.match(hubHtml, /Hub Grocers/)
  assert.match(hubHtml, /3 of 3 free listings remaining/)

  // Selecting Yearly plan directly on the Web Billing Hub creates a Razorpay order scoped to hubShopId
  const selectRes = await app.request('https://lastcart.example.test/billing/portal/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ portalToken, plan: 'yearly' }),
  }, env)
  assert.equal(selectRes.status, 201)
  const checkout = await selectRes.json()
  assert.equal(checkout.shopId, hubShopId)
  assert.equal(checkout.plan, 'yearly')
  assert.equal(checkout.amountPaise, 1999900)
  assert.ok(checkout.sessionToken)

  // Verify payment & confirm Web Billing Hub now displays PRO ANNUAL ACTIVE + entitlement history
  const payId = 'pay_hub_yearly_1'
  mockPayments[payId] = {
    id: payId, order_id: checkout.gatewayOrderId, amount: 1999900, currency: 'INR', status: 'captured',
    notes: mockOrders[checkout.gatewayOrderId].notes,
  }
  const sig = createHmac('sha256', rzpSecret).update(`${checkout.gatewayOrderId}|${payId}`).digest('hex')
  const verRes = await app.request('https://lastcart.example.test/billing/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionToken: checkout.sessionToken,
      razorpay_order_id: checkout.gatewayOrderId,
      razorpay_payment_id: payId,
      razorpay_signature: sig,
    }),
  }, env)
  assert.equal(verRes.status, 200)

  // Purchase confirmation email (Gmail webhook) + Expo Push notification dispatched
  const receiptMail = sentEmails.find(m => m.body?.subject?.includes('LastCart Plan Active'))
  assert.ok(receiptMail, 'expected purchase confirmation email via Gmail webhook')
  assert.equal(receiptMail.body.token, 'gmail-webhook-secret-token')
  assert.equal(receiptMail.body.to, 'hub@example.test')
  assert.match(receiptMail.body.body, /Hub Grocers/)
  assert.match(receiptMail.body.body, /19,999/)
  assert.match(receiptMail.body.body, /pay_hub_yearly_1/)
  assert.match(receiptMail.body.body, /rzp_pay_hub_yearly_1/)
  assert.match(receiptMail.body.body, /https:\/\/lastcart\.example\.test\/billing/)

  const planPush = sentPushes.find(p => p.body?.data?.type === 'billing_activated')
  assert.ok(planPush, 'expected Expo Push notification on plan purchase')
  assert.equal(planPush.body.to, 'ExponentPushToken[hub_owner_device_01]')
  assert.match(planPush.body.title, /Pro Annual Pass.*active/)
  assert.match(planPush.body.body, /Hub Grocers/)

  const hubAfter = await (await app.request(portalSession.portalUrl, {}, env)).text()
  assert.match(hubAfter, /PRO ANNUAL ACTIVE/)
  assert.match(hubAfter, /Pro Yearly Plan/)
  assert.match(hubAfter, /rzp_pay_hub_yearly_1/)
  assert.match(hubAfter, /View Receipt/)

  // Printable & downloadable itemized receipt on /billing/receipt
  const receiptUrl = `https://lastcart.example.test/billing/receipt?portal=${encodeURIComponent(portalToken)}&ref=rzp_pay_hub_yearly_1`
  const receiptRes = await app.request(receiptUrl, {}, env)
  assert.equal(receiptRes.status, 200)
  const receiptHtml = await receiptRes.text()
  assert.match(receiptHtml, /LASTCART BILLING RECEIPT/)
  assert.match(receiptHtml, /rzp_pay_hub_yearly_1/)
  assert.match(receiptHtml, /19,999/)
  assert.match(receiptHtml, /Print \/ Save PDF/)
  const dlRes = await app.request(`${receiptUrl}&download=1`, {}, env)
  assert.equal(dlRes.status, 200)
  assert.match(dlRes.headers.get('content-disposition') || '', /attachment; filename="LastCart-Receipt-rzp_pay_hub_yearly_1\.html"/)

  // Legal compliance endpoints (/ + /privacy + /terms) return 200 cleanly
  const homeRes = await app.request('https://lastcart.example.test/', {}, env)
  assert.equal(homeRes.status, 200)
  const homeHtml = await homeRes.text()
  assert.match(homeHtml, /href="\/billing"/)
  assert.match(homeHtml, /href="\/privacy"/)
  const privRes = await app.request('https://lastcart.example.test/privacy', {}, env)
  assert.equal(privRes.status, 200)
  assert.match(privRes.headers.get('content-security-policy') || '', /default-src 'none'/)
  const privHtml = await privRes.text()
  assert.match(privHtml, /id="delete-account"/)
  assert.match(privHtml, /com\.lastcart\.mobile/)
  const termsRes = await app.request('https://lastcart.example.test/terms', {}, env)
  assert.equal(termsRes.status, 200)
  assert.match(await termsRes.text(), /href="\/privacy"/)

  // Installer landing + Android/iOS store redirect endpoints & version metadata
  const dlPage = await app.request('https://lastcart.example.test/download', {}, env)
  assert.equal(dlPage.status, 200)
  assert.match(await dlPage.text(), /\/download\/android/)
  const apkRedir = await app.request('https://lastcart.example.test/download/android', {}, {
    ...env, ANDROID_APK_URL: 'https://github.com/ArushKshatriya/LastCart/releases/latest/download/lastcart.apk',
  })
  assert.equal(apkRedir.status, 302)
  assert.match(apkRedir.headers.get('location') || '', /lastcart\.apk$/)
  const playRedir = await app.request('https://lastcart.example.test/download/android', {}, {
    ...env,
    ANDROID_APK_URL: 'https://github.com/ArushKshatriya/LastCart/releases/latest/download/lastcart.apk',
    ANDROID_STORE_URL: 'https://play.google.com/store/apps/details?id=com.lastcart.mobile',
  })
  assert.equal(playRedir.status, 302)
  assert.equal(playRedir.headers.get('location'), 'https://play.google.com/store/apps/details?id=com.lastcart.mobile')
  const iosRedir = await app.request('https://lastcart.example.test/download/ios', {}, {
    ...env, IOS_STORE_URL: 'https://apps.apple.com/app/id0000000000',
  })
  assert.equal(iosRedir.status, 302)
  assert.equal(iosRedir.headers.get('location'), 'https://apps.apple.com/app/id0000000000')
  const appVerRes = await app.request('https://lastcart.example.test/v1/app/version', {}, {
    ...env, LATEST_APP_VERSION: '1.2.0', MIN_APP_VERSION: '1.0.0',
  })
  assert.equal(appVerRes.status, 200)
  assert.equal((await appVerRes.json()).latestVersion, '1.2.0')

  // Technical SEO: canonical tags, Google Search verification, sitemap, robots, OG assets, and workers.dev noindex
  const seoHome = await app.request('https://lastcart.pages.dev/', {}, {
    ...env, BETTER_AUTH_URL: 'https://lastcart.pages.dev', GOOGLE_SITE_VERIFICATION: 'test-gsc-token',
  })
  assert.equal(seoHome.status, 200)
  assert.match(seoHome.headers.get('x-robots-tag') || '', /index, follow/)
  const seoHomeHtml = await seoHome.text()
  assert.match(seoHomeHtml, /<link rel="canonical" href="https:\/\/lastcart\.pages\.dev\/">/)
  assert.match(seoHomeHtml, /google-site-verification" content="test-gsc-token"/)
  assert.match(seoHomeHtml, /application\/ld\+json/)
  const workerCopyHome = await app.request('https://lastcart.arush-kshatriya.workers.dev/', {}, {
    ...env, BETTER_AUTH_URL: 'https://lastcart.pages.dev',
  })
  assert.equal(workerCopyHome.headers.get('x-robots-tag'), 'noindex, nofollow')
  const robotsOk = await app.request('https://lastcart.pages.dev/robots.txt', {}, { ...env, BETTER_AUTH_URL: 'https://lastcart.pages.dev' })
  assert.equal(robotsOk.status, 200)
  assert.match(await robotsOk.text(), /Sitemap: https:\/\/lastcart\.pages\.dev\/sitemap\.xml/)
  const robotsBlock = await app.request('https://lastcart.arush-kshatriya.workers.dev/robots.txt', {}, env)
  assert.match(await robotsBlock.text(), /Disallow: \//)
  const sitemapRes = await app.request('https://lastcart.pages.dev/sitemap.xml', {}, { ...env, BETTER_AUTH_URL: 'https://lastcart.pages.dev' })
  assert.equal(sitemapRes.status, 200)
  assert.match(await sitemapRes.text(), /https:\/\/lastcart\.pages\.dev\/download/)
  assert.equal((await app.request('https://lastcart.pages.dev/brand-icon.png', {}, env)).status, 200)
  const ogPng = await app.request('https://lastcart.pages.dev/og-banner.png', {}, env)
  assert.equal(ogPng.status, 200)
  assert.equal(ogPng.headers.get('content-type'), 'image/png')
  assert.equal((await app.request('https://lastcart.pages.dev/og-banner.svg', {}, env)).status, 200)
  const gscFile = await app.request('https://lastcart.pages.dev/googlebeb8a1d2e0755f74.html', {}, env)
  assert.equal(gscFile.status, 200)
  assert.equal(await gscFile.text(), 'google-site-verification: googlebeb8a1d2e0755f74.html')

  // Direct web billing sign-in for iOS / desktop users via POST /billing/auth/sign-in opens verified portal without exposing bearer token
  const webAuth = await app.request('https://lastcart.example.test/billing/auth/sign-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'hub@example.test', password: 'Password123!' }),
  }, env)
  assert.equal(webAuth.status, 200)
  const webAuthBody = await webAuth.json()
  assert.match(webAuthBody.portalUrl, /^https:\/\/lastcart\.example\.test\/billing\?portal=/)
  assert.equal(webAuthBody.shops?.[0]?.shopId, hubShopId)
  assert.equal(webAuth.headers.get('set-auth-token'), null)
  const directHubRes = await app.request(webAuthBody.portalUrl, {}, env)
  assert.equal(directHubRes.status, 200)
  assert.match(await directHubRes.text(), /PRO ANNUAL ACTIVE/)
})

test('razorpay UPI Autopay subscriptions verify mandate, charge renewals cleanly, and default to hold before KYC', async t => {
  const { DB, request } = await fixture(t)
  const { createHmac } = await import('node:crypto')
  const firebaseApiKey = 'test-firebase-key'
  const rzpKeyId = 'rzp_test_autopay'
  const rzpSecret = 'secret-autopay-key'
  const rzpWebhookSecret = 'secret-autopay-webhook'
  const baseEnv = {
    DB, ALLOW_TEST_RESERVATIONS: '1', PICKUP_SECRET: pickupSecret,
    FIREBASE_WEB_API_KEY: firebaseApiKey, BETTER_AUTH_URL: 'https://lastcart.example.test',
  }
  const liveEnv = {
    ...baseEnv,
    RAZORPAY_KEY_ID: rzpKeyId,
    RAZORPAY_KEY_SECRET: rzpSecret,
    RAZORPAY_WEBHOOK_SECRET: rzpWebhookSecret,
    RAZORPAY_PLAN_MONTHLY: 'plan_monthly_1999',
  }

  /** @type {Record<string, any>} */
  const subs = {}
  /** @type {Record<string, any>} */
  const payments = {}

  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = String(url)
    if (u.includes('identitytoolkit.googleapis.com')) {
      const payload = JSON.parse(String(init.body || '{}'))
      if (u.includes(':signUp')) return Response.json({ localId: `uid-${payload.email}`, email: payload.email, idToken: `id-${payload.email}` })
      if (u.includes(':signInWithPassword')) return Response.json({ localId: `uid-${payload.email}`, email: payload.email, idToken: `id-${payload.email}` })
      if (u.includes(':lookup')) {
        const email = String(payload.idToken || '').replace(/^id-/, '')
        return Response.json({ users: [{ localId: `uid-${email}`, email, emailVerified: true, displayName: email.split('@')[0] }] })
      }
      return Response.json({})
    }
    if (u === 'https://api.razorpay.com/v1/subscriptions') {
      const reqBody = JSON.parse(String(init.body || '{}'))
      const sid = 'sub_autopay_1'
      subs[sid] = { id: sid, plan_id: reqBody.plan_id, status: 'active', notes: reqBody.notes }
      return Response.json(subs[sid], { status: 200 })
    }
    if (u.startsWith('https://api.razorpay.com/v1/subscriptions/')) {
      const sid = decodeURIComponent(u.split('/').pop() || '')
      return subs[sid] ? Response.json(subs[sid], { status: 200 }) : Response.json({}, { status: 404 })
    }
    if (u.startsWith('https://api.razorpay.com/v1/payments/')) {
      const pid = decodeURIComponent(u.split('/').pop() || '')
      return payments[pid] ? Response.json(payments[pid], { status: 200 }) : Response.json({}, { status: 404 })
    }
    if (u.includes('postalpincode') || u.includes('photon') || u.includes('nominatim')) return Response.json([])
    throw new Error(`unexpected fetch: ${u}`)
  })

  await request('/v1/auth/firebase/sign-up', {
    method: 'POST', overrides: baseEnv, payload: { email: 'auto@example.test', password: 'Password123!', name: 'Auto', role: 'shopkeeper' },
  })
  const si = await app.request('https://lastcart.example.test/v1/auth/firebase/sign-in', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'auto@example.test', password: 'Password123!' }),
  }, baseEnv)
  const tok = si.headers.get('set-auth-token')
  const shopRes = await request('/v1/customer/merchant-application', {
    method: 'POST', token: tok, overrides: baseEnv,
    payload: { name: 'Autopay Store', phone: '9820188899', shopNumber: '5', street: 'MG Rd', area: 'Naupada', city: 'Thane', state: 'Maharashtra', district: 'Thane', pin: '400601', termsVersion: TERMS_VERSION },
  })
  const autoShopId = shopRes.body.shopId

  // Before Razorpay KYC keys are set, checkoutAvailable & autopayAvailable stay false
  const beforeHold = await (await app.request('https://lastcart.example.test/v1/merchant/billing', {
    headers: { Authorization: `Bearer ${tok}`, 'X-LastCart-Shop': autoShopId },
  }, baseEnv)).json()
  assert.equal(beforeHold.checkoutAvailable, false)
  assert.equal(beforeHold.autopayAvailable, false)

  // Once keys + plan IDs are active, monthly checkout opens a Razorpay UPI Autopay subscription
  const startSub = await (await app.request('https://lastcart.example.test/v1/merchant/billing/checkout-session', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tok}`, 'X-LastCart-Shop': autoShopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan: 'monthly' }),
  }, liveEnv)).json()
  assert.equal(startSub.autopay, true)
  assert.equal(startSub.gatewaySubscriptionId, 'sub_autopay_1')
  const sessionTok = new URL(startSub.portalUrl).searchParams.get('session')

  const portalHtml = await (await app.request(`https://lastcart.example.test/billing/portal?session=${encodeURIComponent(sessionTok)}`, {}, liveEnv)).text()
  assert.match(portalHtml, /UPI AUTOPAY/)

  const p1 = 'pay_sub_cycle_1'
  payments[p1] = { id: p1, amount: 199900, currency: 'INR', status: 'captured', notes: subs.sub_autopay_1.notes }
  const subSig = createHmac('sha256', rzpSecret).update(`${p1}|sub_autopay_1`).digest('hex')
  const verifySub = await app.request('https://lastcart.example.test/billing/verify', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionToken: sessionTok, razorpay_subscription_id: 'sub_autopay_1', razorpay_payment_id: p1, razorpay_signature: subSig }),
  }, liveEnv)
  assert.equal(verifySub.status, 200)

  // Next month Autopay renewal charge webhook adds another +30 days
  const renewPayload = JSON.stringify({
    event: 'subscription.charged',
    payload: {
      subscription: { entity: { id: 'sub_autopay_1', status: 'active', current_start: 1700000000, current_end: 1702592000, notes: subs.sub_autopay_1.notes } },
      payment: { entity: { id: 'pay_sub_cycle_2', amount: 199900, currency: 'INR', status: 'captured' } },
    },
  })
  const whSig = createHmac('sha256', rzpWebhookSecret).update(renewPayload).digest('hex')
  assert.equal((await app.request('https://lastcart.example.test/v1/webhooks/razorpay', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': whSig }, body: renewPayload,
  }, liveEnv)).status, 200)

  const afterRenew = await (await app.request('https://lastcart.example.test/v1/merchant/billing', {
    headers: { Authorization: `Bearer ${tok}`, 'X-LastCart-Shop': autoShopId },
  }, liveEnv)).json()
  assert.equal(afterRenew.autopay?.status, 'active')
  const totalDays = (afterRenew.activeUntil - Date.now()) / 86_400_000
  assert.ok(totalDays > 59.9 && totalDays < 60.1, `expected ~60 days across 2 charges, got ${totalDays}`)

  // Cancellation webhook marks mandate cancelled while preserving already-paid validity
  const cancelPayload = JSON.stringify({
    event: 'subscription.cancelled',
    payload: { subscription: { entity: { id: 'sub_autopay_1', status: 'cancelled' } } },
  })
  const cancelSig = createHmac('sha256', rzpWebhookSecret).update(cancelPayload).digest('hex')
  assert.equal((await app.request('https://lastcart.example.test/v1/webhooks/razorpay', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': cancelSig }, body: cancelPayload,
  }, liveEnv)).status, 200)
  const afterCancel = await (await app.request('https://lastcart.example.test/v1/merchant/billing', {
    headers: { Authorization: `Bearer ${tok}`, 'X-LastCart-Shop': autoShopId },
  }, liveEnv)).json()
  assert.equal(afterCancel.pro, true)
  assert.equal(afterCancel.autopay, null)
})

test('happy hour rush drops price once in final hour, alerts nearby followers, and enforces craving alert rules', async t => {
  const { DB, request, guest } = await fixture(t)
  const now = Date.now()
  const customerToken = await guest()
  const farToken = await guest()

  const pushes = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).includes('exp.host')) {
      const msgs = JSON.parse(options.body)
      pushes.push(...msgs)
      return Response.json({ data: msgs.map(() => ({ status: 'ok' })) })
    }
    throw new Error(`unexpected fetch: ${url}`)
  })

  // Near shopper sets device + follows shop + saves craving alert (Sourdough >= 40% off within 5 km)
  const dev1 = await request('/v1/customer/push-device', { method: 'PUT', token: customerToken, payload: { token: 'ExponentPushToken[nearhh123456]' }, overrides: { ENABLE_PUSH: '1' } })
  assert.equal(dev1.status, 200)
  await request(`/v1/customer/follows/${shopId}`, { method: 'PUT', token: customerToken, payload: { latitude: 19.2183, longitude: 72.9781, radiusKm: 5 } })
  const savedCraving = await request('/v1/customer/cravings', {
    method: 'POST', token: customerToken,
    payload: { keyword: 'Sourdough', minDiscount: 40, radiusKm: 5, latitude: 19.2183, longitude: 72.9781, locality: 'Thane West' },
  })
  assert.equal(savedCraving.status, 201)
  assert.equal(savedCraving.body.keyword, 'Sourdough')

  // Far shopper sets device + craving alert outside 5km radius
  const dev2 = await request('/v1/customer/push-device', { method: 'PUT', token: farToken, payload: { token: 'ExponentPushToken[farhh1234567]' }, overrides: { ENABLE_PUSH: '1' } })
  assert.equal(dev2.status, 200)
  await request('/v1/customer/cravings', {
    method: 'POST', token: farToken,
    payload: { keyword: 'Sourdough', minDiscount: 40, radiusKm: 5, latitude: 18.5204, longitude: 73.8567, locality: 'Pune' },
  })

  // Reject Happy Hour cut below 15% minimum
  const tooLowHh = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Low HH', brand: 'Oven', category: 'Bakery',
      dateType: 'Best before', dateAt: now + 40 * 60_000, pickupUntil: now + 40 * 60_000,
      listingKind: 'item', dietary: ['pure_veg'],
      pricePaise: 8000, originalPaise: 10000, stock: 2, showContact: true,
      happyHourEnabled: true, happyHourExtraPct: 14, termsVersion: TERMS_VERSION,
    },
  })
  assert.equal(tooLowHh.status, 400)

  // Create batch with Happy Hour +25% extra cut enabled, expiring in 40 mins (final hour)
  const created = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Artisan Sourdough', brand: 'Oven', category: 'Bakery',
      dateType: 'Best before', dateAt: now + 40 * 60_000, pickupUntil: now + 40 * 60_000,
      listingKind: 'item', dietary: ['pure_veg'],
      pricePaise: 8000, originalPaise: 10000, stock: 3, showContact: true,
      happyHourEnabled: true, happyHourExtraPct: 32, termsVersion: TERMS_VERSION,
    },
  })
  assert.equal(created.status, 201)
  assert.equal(created.body.happyHourEnabled, 1)
  assert.equal(created.body.happyHourExtraPct, 32)
  assert.equal((await request(`/v1/merchant/batches/${encodeURIComponent(created.body.id)}`, { method: 'PATCH', token: merchantKey, payload: { happyHourExtraPct: 12 } })).status, 400)
  const updatedHh = await request(`/v1/merchant/batches/${encodeURIComponent(created.body.id)}`, {
    method: 'PATCH', token: merchantKey, payload: { happyHourEnabled: true, happyHourExtraPct: 25 },
  })
  assert.equal(updatedHh.status, 200)
  assert.equal(updatedHh.body.happyHourExtraPct, 25)

  // Before Happy Hour triggers: initial price is ₹80 (20% off) -> does not match 40%+ craving alert yet
  assert.equal(await enqueueCravingAlerts(DB, created.body.id, now), 0)

  // Trigger Happy Hour cron -> slashes ₹80 by 25% -> ₹60 (40% off MRP ₹100) atomically once
  const drops1 = await triggerHappyHourDrops(DB, now)
  assert.equal(drops1, 1)
  assert.equal(await triggerHappyHourDrops(DB, now + 60_000), 0)

  const row = await DB.prepare('SELECT price_paise AS pricePaise, happy_hour_original_paise AS origPrice, happy_hour_triggered_at AS triggeredAt FROM batches WHERE id=?').bind(created.body.id).first()
  assert.equal(row.pricePaise, 6000)
  assert.equal(row.origPrice, 8000)
  assert.ok(row.triggeredAt > 0)

  await sendPendingPromoAlerts({ DB, ENABLE_PUSH: '1' }, now)
  assert.equal(pushes.length, 1)
  assert.equal(pushes[0].to, 'ExponentPushToken[nearhh123456]')
  assert.match(pushes[0].body, /slashed Artisan Sourdough from ₹80 to ₹60/i)

  // Now ₹60 = 40% off MRP -> craving alert matches ONLY the nearby user, not Pune user
  assert.equal(await enqueueCravingAlerts(DB, created.body.id, now), 1)
  await sendPendingPromoAlerts({ DB, ENABLE_PUSH: '1' }, now + 1000)
  assert.equal(pushes.length, 2)
  assert.equal(pushes[1].data.kind, 'craving')

  // Public web share preview + deep link page works
  const dealHtml = await app.request(`https://lastcart.example.test/deal/${encodeURIComponent(created.body.id)}`, {}, { DB })
  assert.equal(dealHtml.status, 200)
  const htmlText = await dealHtml.text()
  assert.match(htmlText, /Artisan Sourdough/)
  assert.match(htmlText, /lastcart:\/\/deal\//)

  // Reject Happy Hour lead time over 2 days (2880 mins) or under 15 mins
  const over2DaysHh = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Too Early HH', brand: 'Oven', category: 'Bakery',
      dateType: 'Best before', dateAt: now + 72 * 3600_000, pickupUntil: now + 72 * 3600_000,
      listingKind: 'item', dietary: ['pure_veg'],
      pricePaise: 8000, originalPaise: 10000, stock: 2, showContact: true,
      happyHourEnabled: true, happyHourExtraPct: 20, happyHourLeadMins: 2881, termsVersion: TERMS_VERSION,
    },
  })
  assert.equal(over2DaysHh.status, 400)

  // Verify custom 2-day (48 hr = 2880 mins) pre-expiry rush triggers cleanly at 36 hrs left
  const twoDayItem = await request('/v1/merchant/batches', {
    method: 'POST', token: merchantKey,
    payload: {
      name: 'Two Day Rush Loaf', brand: 'Oven', category: 'Bakery',
      dateType: 'Best before', dateAt: now + 36 * 3600_000, pickupUntil: now + 36 * 3600_000,
      listingKind: 'item', dietary: ['pure_veg'],
      pricePaise: 10000, originalPaise: 14000, stock: 2, showContact: false,
      happyHourEnabled: true, happyHourExtraPct: 20, happyHourLeadMins: 2880, termsVersion: TERMS_VERSION,
    },
  })
  assert.equal(twoDayItem.status, 201)
  assert.equal(twoDayItem.body.happyHourLeadMins, 2880)

  const twoDayDrops = await triggerHappyHourDrops(DB, now)
  assert.equal(twoDayDrops, 1)
  const twoDayRow = await DB.prepare('SELECT price_paise AS pricePaise, happy_hour_triggered_at AS triggeredAt FROM batches WHERE id=?').bind(twoDayItem.body.id).first()
  assert.equal(twoDayRow.pricePaise, 8000)
  assert.ok(twoDayRow.triggeredAt > 0)

  // Customer can list and delete craving alerts
  const listed = await request('/v1/customer/cravings', { token: customerToken })
  assert.equal(listed.body.items.length, 1)
  assert.equal((await request(`/v1/customer/cravings/${encodeURIComponent(savedCraving.body.id)}`, { method: 'DELETE', token: customerToken })).status, 200)
  assert.equal((await request('/v1/customer/cravings', { token: customerToken })).body.items.length, 0)
})

test('merchant voice-parse handles English, Hindi, and Marathi transcripts and audioBase64 uploads', async t => {
  const { request } = await fixture(t)
  assert.equal((await request('/v1/merchant/voice-parse', { method: 'POST', token: merchantKey, payload: { transcript: 'a' } })).status, 400)

  const res = await request('/v1/merchant/voice-parse', {
    method: 'POST', token: merchantKey,
    payload: { transcript: '10 pav bhaji buns expiring tomorrow, MRP 80, sell for 45' },
  })
  assert.equal(res.status, 200)
  assert.equal(res.body.stock, '10')
  assert.equal(res.body.original, '80')
  assert.equal(res.body.price, '45')
  assert.equal(res.body.category, 'Bakery')

  const sampleB64 = Buffer.from('fake-m4a-audio-bytes-'.repeat(8)).toString('base64')
  const audioRes = await request('/v1/merchant/voice-parse', {
    method: 'POST', token: merchantKey,
    payload: { audioBase64: sampleB64 },
    overrides: {
      AI: {
        run: async (model, input) => {
          if (model.includes('whisper')) {
            assert.equal(typeof input.audio, 'string')
            return { text: '6 croissants expiring tomorrow, MRP 120, sell for 60' }
          }
          return { response: '' }
        },
      },
    },
  })
  assert.equal(audioRes.status, 200)
  assert.equal(audioRes.body.stock, '6')
  assert.equal(audioRes.body.original, '120')
  assert.equal(audioRes.body.price, '60')
  assert.equal(audioRes.body.engine, 'cloudflare-workers-ai-whisper')

  const bagRes = await request('/v1/merchant/voice-parse', {
    method: 'POST', token: merchantKey,
    payload: { mode: 'bag_items', transcript: '2 butter croissants MRP 60 and 1 sourdough loaf MRP 120' },
  })
  assert.equal(bagRes.status, 200)
  assert.equal(bagRes.body.items.length, 2)
  assert.equal(bagRes.body.items[0].qty, 2)
  assert.equal(bagRes.body.items[0].mrp, '60')
  assert.equal(bagRes.body.items[1].qty, 1)
  assert.equal(bagRes.body.items[1].mrp, '120')
})

test('authenticated merchant image upload accepts > 8 KB PNGs up to 2 MB while enforcing > 2 MB limit', async t => {
  const { DB } = await fixture(t)
  const pngHeader = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
  const largePng = new Uint8Array(100_000)
  largePng.set(pngHeader, 0)

  const env = { DB, MERCHANT_KEY: merchantKey, MERCHANT_SHOP_ID: shopId }
  const unauthBig = await app.request('https://lastcart.example.test/v1/merchant/batches/local-1/image', {
    method: 'PUT',
    headers: { 'Content-Type': 'image/png' },
    body: largePng,
  }, env)
  assert.equal(unauthBig.status, 413)

  const uploaded = await app.request('https://lastcart.example.test/v1/merchant/batches/local-1/image', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${merchantKey}`, 'Content-Type': 'image/png' },
    body: largePng,
  }, env)
  assert.equal(uploaded.status, 200)
  const uploadedJson = await uploaded.json()
  assert.match(uploadedJson.imageKey, /^batch\/local-1\/.*\.png$/)

  const fetched = await app.request(`https://lastcart.example.test/v1/images/${uploadedJson.imageKey.slice(6)}`, {}, env)
  assert.equal(fetched.status, 200)
  assert.equal((await fetched.arrayBuffer()).byteLength, 100_000)

  const tooBig = new Uint8Array(2_100_000)
  tooBig.set(pngHeader, 0)
  const rejected = await app.request('https://lastcart.example.test/v1/merchant/batches/local-1/image', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${merchantKey}`, 'Content-Type': 'image/png' },
    body: tooBig,
  }, env)
  assert.equal(rejected.status, 413)
})

test('unsafe images (nudity, intoxicants, harmful content) are flagged, not saved, and revert batch to backup SVG', async t => {
  const { DB } = await fixture(t)
  const pngHeader = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
  const smallPng = new Uint8Array(64)
  smallPng.set(pngHeader, 0)
  const env = { DB, MERCHANT_KEY: merchantKey, MERCHANT_SHOP_ID: shopId }

  // 1. First upload a safe photo
  const safeRes = await app.request('https://lastcart.example.test/v1/merchant/batches/local-1/image', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${merchantKey}`, 'Content-Type': 'image/png' },
    body: smallPng,
  }, {
    ...env,
    AI: { run: async () => ({ response: '{"safe":true,"category":"clean","reason":"fresh sourdough bread"}' }) },
  })
  assert.equal(safeRes.status, 200)
  const safeJson = await safeRes.json()
  assert.ok(safeJson.imagePath)

  // 2. Upload an image flagged for intoxicants/nudity via AI vision -> 422 prohibited_image & clears photo to backup SVG
  const unsafeRes = await app.request('https://lastcart.example.test/v1/merchant/batches/local-1/image', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${merchantKey}`, 'Content-Type': 'image/png' },
    body: smallPng,
  }, {
    ...env,
    AI: { run: async () => ({ response: '{"safe":false,"category":"nudity","reason":"explicit nudity detected"}' }) },
  })
  assert.equal(unsafeRes.status, 422)
  const unsafeJson = await unsafeRes.json()
  assert.equal(unsafeJson.error, 'prohibited_image')
  assert.equal(unsafeJson.reason, 'nudity')
  assert.equal(unsafeJson.fallbackSvg, true)
  assert.equal(unsafeJson.imagePath, null)

  // Batch stays approved & falls back to backup SVG (image_key = NULL)
  const row = await DB.prepare('SELECT image_key AS imageKey, moderation_status AS status FROM batches WHERE id=?').bind('local-1').first()
  assert.equal(row.imageKey, null)
  assert.equal(row.status, 'approved')

  // Public deal endpoint shows imagePath = null + svg art = 'bread'
  const dealsRes = await app.request('https://lastcart.example.test/v1/deals?locality=Thane%20West', {}, env)
  const dealsJson = await dealsRes.json()
  const breadDeal = dealsJson.items.find(d => d.id === 'local-1')
  assert.equal(breadDeal.imagePath, null)
  assert.equal(breadDeal.art, 'bread')

  // 3. Embedded intoxicant metadata is flagged even without AI binding
  const beerMeta = Buffer.concat([Buffer.from(pngHeader), Buffer.from('vodka liquor bottle promo')])
  const metaRes = await app.request('https://lastcart.example.test/v1/merchant/batches/local-6/image', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${merchantKey}`, 'Content-Type': 'image/png' },
    body: beerMeta,
  }, env)
  assert.equal(metaRes.status, 422)
  const metaJson = await metaRes.json()
  assert.equal(metaJson.error, 'prohibited_image')
  assert.equal(metaJson.reason, 'intoxicatives')
})

test('merchant pickup preview inspects order items, photo, quantity, and remaining stock non-destructively', async t => {
  const { request, guest, reserve } = await fixture(t)
  const now = Date.now()
  const created = await request('/v1/merchant/batches', {
    method: 'POST',
    token: merchantKey,
    payload: {
      name: 'Fresh Alphonsos',
      brand: '',
      category: 'Produce',
      dietary: ['pure_veg'],
      pricePaise: 12000,
      originalPaise: 16000,
      stock: 5,
      dateType: 'Use by',
      pickupUntil: now + 3_600_000,
      dateAt: now + 86_400_000,
      termsVersion: '2026-12-09',
    },
  })
  assert.equal(created.status, 201)
  const batchId = created.body.id

  const buyer = await guest()
  const order = await reserve(buyer, 'qr-preview-1', [{ batchId, quantity: 2 }])
  assert.equal(order.status, 201)

  // Preview via 6-char short code does not redeem yet and returns item metadata + remainingStock
  const previewShort = await request('/v1/merchant/pickups/preview', {
    method: 'POST',
    token: merchantKey,
    payload: { code: order.body.pickupShortCode },
  })
  assert.equal(previewShort.status, 200)
  assert.equal(previewShort.body.status, 'reserved')
  assert.equal(previewShort.body.totalPaise, 24000)
  assert.equal(previewShort.body.items.length, 1)
  assert.equal(previewShort.body.items[0].batchId, batchId)
  assert.equal(previewShort.body.items[0].quantity, 2)
  assert.equal(previewShort.body.items[0].remainingStock, 3)
  assert.equal(previewShort.body.items[0].category, 'Produce')

  // Redeem afterwards still succeeds cleanly
  const redeemed = await request('/v1/merchant/pickups/redeem', {
    method: 'POST',
    token: merchantKey,
    payload: { code: order.body.pickupCode },
  })
  assert.equal(redeemed.status, 200)
  assert.equal(redeemed.body.status, 'collected')

  // Subsequent preview after collection rejects with 409 pickup_unavailable
  const afterCollect = await request('/v1/merchant/pickups/preview', {
    method: 'POST',
    token: merchantKey,
    payload: { code: order.body.pickupCode },
  })
  assert.equal(afterCollect.status, 409)
  assert.equal(afterCollect.body.error, 'pickup_unavailable')
})

test('bulk close-out extends expiring stock, clears expired items, and marks remaining stock sold out', async t => {
  const { DB, request, guest, reserve, stock } = await fixture(t)
  const now = Date.now()
  const expiring = await request('/v1/merchant/batches', {
    method: 'POST',
    token: merchantKey,
    payload: {
      name: 'Night Buns',
      brand: '',
      category: 'Bakery',
      dietary: ['pure_veg'],
      pricePaise: 4000,
      originalPaise: 8000,
      stock: 5,
      dateType: 'Use by',
      pickupUntil: now + 2 * 3_600_000,
      dateAt: now + 4 * 3_600_000,
      termsVersion: '2026-12-09',
    },
  })
  assert.equal(expiring.status, 201)
  const expiringId = expiring.body.id

  const second = await request('/v1/merchant/batches', {
    method: 'POST',
    token: merchantKey,
    payload: {
      name: 'Tomorrow Cheese',
      brand: '',
      category: 'Dairy',
      dietary: ['pure_veg'],
      pricePaise: 9000,
      originalPaise: 12000,
      stock: 3,
      dateType: 'Use by',
      pickupUntil: now + 48 * 3_600_000,
      dateAt: now + 48 * 3_600_000,
      termsVersion: '2026-12-09',
    },
  })
  assert.equal(second.status, 201)
  const secondId = second.body.id

  // Reserve 1 of secondId so we confirm active holds cancel cleanly during sold_out_all
  const buyer = await guest()
  const hold = await reserve(buyer, 'bulk-close-hold', [{ batchId: secondId, quantity: 1 }])
  assert.equal(hold.status, 201)

  // 1. Extend expiring +24h only bumps batches within 12h horizon
  const extRes = await request('/v1/merchant/batches/bulk-close-out', {
    method: 'POST',
    token: merchantKey,
    payload: { action: 'extend_expiring' },
  })
  assert.equal(extRes.status, 200)
  assert.equal(extRes.body.updatedCount, 1)
  const extRow = await DB.prepare('SELECT pickup_until AS pickupUntil, date_at AS dateAt FROM batches WHERE id=?').bind(expiringId).first()
  assert.ok(extRow.pickupUntil > now + 24 * 3_600_000)
  assert.ok(extRow.dateAt >= extRow.pickupUntil)

  // 2. Force an item expired and verify clear_expired suspends & zeros it without closing Tomorrow Cheese
  await DB.prepare('UPDATE batches SET pickup_until=? WHERE id=?').bind(now - 60_000, expiringId).run()
  const clearRes = await request('/v1/merchant/batches/bulk-close-out', {
    method: 'POST',
    token: merchantKey,
    payload: { action: 'clear_expired' },
  })
  assert.equal(clearRes.status, 200)
  assert.ok(clearRes.body.updatedCount >= 1)
  const clearedRow = await DB.prepare('SELECT suspended, stock FROM batches WHERE id=?').bind(expiringId).first()
  assert.equal(clearedRow.suspended, 1)
  assert.equal(clearedRow.stock, 0)
  assert.equal(await stock(secondId), 2)

  // 3. Mark all remaining sold out suspends remaining open stock & cancels active holds
  const closeRes = await request('/v1/merchant/batches/bulk-close-out', {
    method: 'POST',
    token: merchantKey,
    payload: { action: 'sold_out_all' },
  })
  assert.equal(closeRes.status, 200)
  assert.ok(closeRes.body.updatedCount >= 1)
  assert.equal(await stock(secondId), 0)
  const closedHold = await DB.prepare('SELECT status FROM orders WHERE id=?').bind(hold.body.id).first()
  assert.equal(closedHold.status, 'cancelled')
})

test('live-alerts returns merged real-time shop drops, happy hour drops, craving matches, and pickup reminders', async t => {
  const { DB, request, guest, reserve } = await fixture(t)
  const now = Date.now()
  const buyer = await guest()

  assert.equal((await request(`/v1/customer/follows/${shopId}`, {
    method: 'PUT', token: buyer, payload: { latitude: 19.2183, longitude: 72.9781, radiusKm: 10 },
  })).status, 200)

  const created = await request('/v1/merchant/batches', {
    method: 'POST',
    token: merchantKey,
    payload: {
      name: 'Mango Kefir',
      brand: 'Corner Dairy',
      category: 'Dairy',
      dietary: ['pure_veg'],
      pricePaise: 5000,
      originalPaise: 10000,
      stock: 4,
      dateType: 'Use by',
      pickupUntil: now + 3_600_000,
      dateAt: now + 86_400_000,
      happyHourEnabled: true,
      happyHourExtraPct: 20,
      happyHourLeadMins: 60,
      termsVersion: '2026-12-09',
    },
  })
  assert.equal(created.status, 201)
  const batchId = created.body.id

  // Also reserve a batch & seed a pickup reminder notification
  const order = await reserve(buyer, 'live-alert-order', [{ batchId, quantity: 1 }])
  assert.equal(order.status, 201)
  const buyerUser = (await DB.prepare('SELECT user_id FROM orders WHERE id=?').bind(order.body.id).first()).user_id
  await DB.prepare("INSERT INTO notifications(user_id,order_id,event,created_at,push_state) VALUES(?,?,'expiring_soon',?,'submitted')")
    .bind(buyerUser, order.body.id, now + 1000).run()

  const feed = await request('/v1/customer/live-alerts', { token: buyer })
  assert.equal(feed.status, 200)
  assert.ok(Array.isArray(feed.body.items))
  assert.ok(feed.body.items.some(item => item.orderId === order.body.id && item.kind === 'expiring_soon'))
  assert.ok(feed.body.items.some(item => item.batchId === batchId && item.kind === 'shop_drop'))
})

test('PATCH /v1/merchant/profile updates shop name, contact phone, and search index', async t => {
  const { DB, request } = await fixture(t)
  const env = {
    DB,
    ALLOW_TEST_RESERVATIONS: '1',
    PICKUP_SECRET: pickupSecret,
    BETTER_AUTH_URL: 'https://lastcart.example.test',
    BETTER_AUTH_SECRET: 'local-test-auth-secret-not-for-production',
    FIREBASE_WEB_API_KEY: 'test-firebase-key',
  }
  t.mock.method(globalThis, 'fetch', async url => {
    const endpoint = String(url).split('?')[0].split('/').at(-1)
    if (endpoint === 'accounts:signInWithPassword') {
      return Response.json({ idToken: 'fb-profile-tok', localId: 'fb-profile-uid', email: 'profile@example.test' })
    }
    if (endpoint === 'accounts:lookup') {
      return Response.json({ users: [{ localId: 'fb-profile-uid', email: 'profile@example.test', emailVerified: true, displayName: 'Corner Oven' }] })
    }
    return Response.json({ features: [] })
  })

  const siRaw = await app.request('http://localhost/v1/auth/firebase/sign-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'profile@example.test', password: 'password123' }),
  }, env)
  const token = siRaw.headers.get('set-auth-token')

  const createdShop = await request('/v1/customer/merchant-application', {
    method: 'POST',
    token,
    overrides: env,
    payload: {
      name: 'Old Bakery',
      phone: '+91 98201 11122',
      shopNumber: 'Shop 4',
      street: 'Pokhran Rd 2',
      area: 'Thane West',
      city: 'Thane',
      state: 'Maharashtra',
      district: 'Thane',
      pin: '400601',
      latitude: 19.2183,
      longitude: 72.9781,
      openTime: '08:30',
      closeTime: '21:30',
      termsVersion: TERMS_VERSION,
    },
  })
  assert.equal(createdShop.status, 201)
  const targetShopId = createdShop.body.shopId

  const batchRes = await app.request('http://localhost/v1/merchant/batches', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': targetShopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Artisan Rye Loaf',
      brand: '',
      category: 'Bakery',
      dietary: ['pure_veg'],
      pricePaise: 7000,
      originalPaise: 10000,
      stock: 3,
      dateType: 'Use by',
      pickupUntil: Date.now() + 3_600_000,
      dateAt: Date.now() + 86_400_000,
      termsVersion: '2026-12-09',
    }),
  }, env)
  assert.equal(batchRes.status, 201)
  const batchJson = await batchRes.json()

  const updatedRes = await app.request('http://localhost/v1/merchant/profile', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': targetShopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Sunrise Oven Kitchen', phone: '+91 98201 77665' }),
  }, env)
  assert.equal(updatedRes.status, 200)
  const updatedJson = await updatedRes.json()
  assert.equal(updatedJson.name, 'Sunrise Oven Kitchen')
  assert.equal(updatedJson.phone, '+919820177665')

  const shopRow = await DB.prepare('SELECT name FROM shops WHERE id=?').bind(targetShopId).first()
  assert.equal(shopRow.name, 'Sunrise Oven Kitchen')
  const ftsRow = await DB.prepare('SELECT shop FROM batch_search WHERE batch_id=?').bind(batchJson.id).first()
  assert.equal(ftsRow.shop, 'Sunrise Oven Kitchen')
  const appsCheck = await request('/v1/customer/merchant-application', { token, overrides: env })
  assert.equal(appsCheck.body.items[0].name, 'Sunrise Oven Kitchen')
  assert.equal(appsCheck.body.items[0].phone, '+919820177665')
})

test('Direct UPI billing portal accepts UTRs, prevents duplicate/unverified activation, and activates cleanly upon operator approval', async t => {
  const { DB, request } = await fixture(t)
  const sentEmails = []
  const sentPushes = []
  const operatorKey = 'operator-test-secret-key-9999999999'
  const gmailHookUrl = 'https://script.google.com/macros/s/test-lastcart-upi-mailer/exec'

  const env = {
    DB, ALLOW_TEST_RESERVATIONS: '1', PICKUP_SECRET: pickupSecret,
    FIREBASE_WEB_API_KEY: 'test-firebase-upi-key',
    BETTER_AUTH_URL: 'https://lastcart.example.test',
    UPI_VPA: 'arush.kshatriya@okhdfcbank',
    UPI_NUMBER: '9969701706',
    UPI_PAYEE_NAME: 'LastCart',
    BILLING_ADMIN_EMAIL: 'arush.kshatriya@gmail.com',
    OPERATOR_KEY: operatorKey,
    MAIL_WEBHOOK_URL: gmailHookUrl,
    MAIL_WEBHOOK_TOKEN: 'gmail-webhook-secret-token',
    ENABLE_PUSH: '1',
  }

  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = String(url)
    if (u === gmailHookUrl) {
      sentEmails.push(JSON.parse(String(init.body || '{}')))
      return Response.json({ status: 'success' }, { status: 200 })
    }
    if (u === 'https://exp.host/--/api/v2/push/send') {
      const messages = JSON.parse(String(init.body || '[]'))
      sentPushes.push(...messages)
      return Response.json({ data: messages.map(() => ({ status: 'ok' })) }, { status: 200 })
    }
    if (u.includes('identitytoolkit.googleapis.com')) {
      const payload = JSON.parse(String(init.body || '{}'))
      if (u.includes(':signUp') || u.includes(':signInWithPassword')) {
        return Response.json({ localId: `uid-${payload.email}`, email: payload.email, idToken: `id-${payload.email}` })
      }
      if (u.includes(':lookup')) {
        const email = String(payload.idToken || '').replace(/^id-/, '')
        return Response.json({ users: [{ localId: `uid-${email}`, email, emailVerified: true, displayName: 'Owner' }] })
      }
      return Response.json({})
    }
    if (u.includes('postalpincode') || u.includes('photon') || u.includes('nominatim')) return Response.json([])
    throw new Error(`unexpected fetch in test: ${u}`)
  })

  await request('/v1/auth/firebase/sign-up', {
    method: 'POST', overrides: env,
    payload: { email: 'upi-shop@example.test', password: 'Password123!', name: 'UPI Shop Owner', role: 'shopkeeper' },
  })
  const si = await app.request('https://lastcart.example.test/v1/auth/firebase/sign-in', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'upi-shop@example.test', password: 'Password123!' }),
  }, env)
  const token = si.headers.get('set-auth-token')
  const appRes = await request('/v1/customer/merchant-application', {
    method: 'POST', token, overrides: env,
    payload: {
      name: 'Direct UPI Bakery', phone: '9820012345', shopNumber: '9', street: 'Hill Rd', area: 'Bandra',
      city: 'Mumbai', state: 'Maharashtra', district: 'Mumbai Suburban', pin: '400050', termsVersion: TERMS_VERSION,
    },
  })
  assert.equal(appRes.status, 201)
  const shopId = appRes.body.shopId

  await request('/v1/customer/push-device', {
    method: 'PUT', token, overrides: env,
    payload: { token: 'ExponentPushToken[upi_owner_dev_1]' },
  })

  const overview = await (await app.request('https://lastcart.example.test/v1/merchant/billing', {
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': shopId },
  }, env)).json()
  assert.equal(overview.checkoutAvailable, false)
  assert.equal(overview.directUpiAvailable, true)
  assert.equal(overview.directUpi?.vpa, 'arush.kshatriya@okhdfcbank')
  assert.equal(overview.directUpi?.number, '9969701706')

  const portalRes = await app.request('https://lastcart.example.test/v1/merchant/billing/portal-session', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': shopId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnUrl: 'lastcart://shopkeeper?tab=billing' }),
  }, env)
  assert.equal(portalRes.status, 201)
  const portalToken = new URL((await portalRes.json()).portalUrl).searchParams.get('portal')
  assert.ok(portalToken)

  // Selecting monthly plan returns direct UPI QR SVG + deep link + number without requiring Razorpay
  const sel1 = await app.request('https://lastcart.example.test/billing/portal/checkout', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ portalToken, plan: 'monthly' }),
  }, env)
  assert.equal(sel1.status, 201)
  const chk1 = await sel1.json()
  assert.equal(chk1.gatewayConfigured, false)
  assert.equal(chk1.directUpiConfigured, true)
  assert.equal(chk1.directUpi?.vpa, 'arush.kshatriya@okhdfcbank')
  assert.equal(chk1.directUpi?.number, '9969701706')
  assert.match(chk1.directUpi?.upiUri || '', /^upi:\/\/pay\?pa=arush\.kshatriya%40okhdfcbank.*&am=1999\.00/)
  assert.match(chk1.directUpi?.qrSvg || '', /^<svg /)

  const sessionPage = await app.request(`https://lastcart.example.test/billing/portal?session=${encodeURIComponent(chk1.sessionToken)}`, {}, env)
  assert.equal(sessionPage.status, 200)
  const sessionHtml = await sessionPage.text()
  assert.match(sessionHtml, /arush\.kshatriya@okhdfcbank/)
  assert.match(sessionHtml, /9969701706/)
  assert.match(sessionHtml, /Open UPI App/)

  // Too-short / invalid UTR is rejected
  const badUtr = await app.request('https://lastcart.example.test/billing/direct-upi/submit', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionToken: chk1.sessionToken, utr: '123' }),
  }, env)
  assert.equal(badUtr.status, 400)

  // Valid UTR submission queues pending review and alerts admin without granting plan yet
  const sub1 = await app.request('https://lastcart.example.test/billing/direct-upi/submit', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionToken: chk1.sessionToken, utr: '435678901234' }),
  }, env)
  assert.equal(sub1.status, 201)
  const sub1Body = await sub1.json()
  assert.equal(sub1Body.utr, '435678901234')

  const adminAlert = sentEmails.find(m => m.to === 'arush.kshatriya@gmail.com' && m.subject?.includes('435678901234'))
  assert.ok(adminAlert, 'expected admin verification email for submitted UTR')

  const stillPending = await (await app.request('https://lastcart.example.test/v1/merchant/billing', {
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': shopId },
  }, env)).json()
  assert.equal(stillPending.pro, false)

  // Submitting duplicate UTR on another session fails cleanly (409)
  const sel2 = await (await app.request('https://lastcart.example.test/billing/portal/checkout', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ portalToken, plan: 'item' }),
  }, env)).json()
  const dupUtr = await app.request('https://lastcart.example.test/billing/direct-upi/submit', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionToken: sel2.sessionToken, utr: '435678901234' }),
  }, env)
  assert.equal(dupUtr.status, 409)

  // Submit separate UTR for item checkout to test rejection path
  const sub2 = await app.request('https://lastcart.example.test/billing/direct-upi/submit', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionToken: sel2.sessionToken, utr: '998877665544' }),
  }, env)
  assert.equal(sub2.status, 201)
  const sub2Body = await sub2.json()

  // Operator auth required
  assert.equal((await app.request('https://lastcart.example.test/v1/operator/billing/upi-requests', {}, env)).status, 401)
  assert.equal((await app.request(`https://lastcart.example.test/v1/operator/billing/upi-requests/${sub1Body.requestId}/review`, {
    method: 'POST', headers: { Authorization: 'Bearer wrong-key', 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approved' }),
  }, env)).status, 401)

  const queueRes = await app.request('https://lastcart.example.test/v1/operator/billing/upi-requests', {
    headers: { Authorization: `Bearer ${operatorKey}` },
  }, env)
  assert.equal(queueRes.status, 200)
  const queueJson = await queueRes.json()
  assert.equal(queueJson.items.length, 2)

  // Rejecting UTR 2 grants nothing
  const rejRes = await app.request(`https://lastcart.example.test/v1/operator/billing/upi-requests/${sub2Body.requestId}/review`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${operatorKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'rejected' }),
  }, env)
  assert.equal(rejRes.status, 200)
  const afterRej = await (await app.request('https://lastcart.example.test/v1/merchant/billing', {
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': shopId },
  }, env)).json()
  assert.equal(afterRej.pro, false)
  assert.equal(afterRej.credits, 0)

  // Approving UTR 1 grants Monthly Pro, sends receipt email & Expo push, and generates Direct UPI receipt
  const appUpiRes = await app.request(`https://lastcart.example.test/v1/operator/billing/upi-requests/${sub1Body.requestId}/review`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${operatorKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approved' }),
  }, env)
  assert.equal(appUpiRes.status, 200)
  const afterApprove = await (await app.request('https://lastcart.example.test/v1/merchant/billing', {
    headers: { Authorization: `Bearer ${token}`, 'X-LastCart-Shop': shopId },
  }, env)).json()
  assert.equal(afterApprove.pro, true)
  assert.equal(afterApprove.activePlan, 'monthly')

  const ownerReceipt = sentEmails.find(m => m.to === 'upi-shop@example.test' && m.subject?.includes('LastCart Plan Active'))
  assert.ok(ownerReceipt, 'expected shopkeeper receipt email on approval')
  assert.match(ownerReceipt.body, /Direct UPI Transfer/)
  assert.match(ownerReceipt.body, /435678901234/)

  assert.ok(sentPushes.some(p => p.to === 'ExponentPushToken[upi_owner_dev_1]' && p.data?.type === 'billing_activated'))

  const receiptRes = await app.request(`https://lastcart.example.test/billing/receipt?portal=${encodeURIComponent(portalToken)}&ref=${encodeURIComponent('upi_435678901234')}`, {}, env)
  assert.equal(receiptRes.status, 200)
  const receiptHtml = await receiptRes.text()
  assert.match(receiptHtml, /Direct UPI Transfer/)
  assert.match(receiptHtml, /435678901234/)
  assert.match(receiptHtml, /1,999/)
})

test('strong password policy is enforced on sign-up/reset and profile change-password updates Firebase password cleanly', async t => {
  const { DB, request } = await fixture(t)
  const host = 'https://lastcart.example.test'
  let currentPassword = 'OldPassword1!'

  const fbEnv = {
    DB, BETTER_AUTH_URL: host, FIREBASE_WEB_API_KEY: 'test-firebase-pw-key',
  }

  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = String(url)
    const payload = JSON.parse(String(init.body || '{}'))
    if (u.includes('identitytoolkit.googleapis.com')) {
      if (u.includes(':signUp')) return Response.json({ localId: 'fb-pw-uid', email: payload.email, idToken: 'id-signup' })
      if (u.includes(':sendOobCode')) return Response.json({ email: payload.email })
      if (u.includes(':signInWithPassword')) {
        if (payload.password !== currentPassword) {
          return Response.json({ error: { message: 'INVALID_LOGIN_CREDENTIALS' } }, { status: 400 })
        }
        return Response.json({ localId: 'fb-pw-uid', email: payload.email, idToken: 'id-verified-pw' })
      }
      if (u.includes(':lookup')) {
        return Response.json({ users: [{ localId: 'fb-pw-uid', email: 'pwuser@example.test', emailVerified: true, displayName: 'PW User' }] })
      }
      if (u.includes(':update')) {
        if (payload.password) currentPassword = payload.password
        return Response.json({ localId: 'fb-pw-uid', email: 'pwuser@example.test', idToken: 'id-updated' })
      }
    }
    throw new Error(`unexpected fetch: ${u}`)
  })

  // Weak passwords rejected across sign-up (<8, no capital, no small, no special)
  for (const [badPw, expectedCode] of [
    ['Short1!', 'PASSWORD_TOO_SHORT'],
    ['alllowercase1!', 'PASSWORD_TOO_WEAK'],
    ['ALLUPPERCASE1!', 'PASSWORD_TOO_WEAK'],
    ['NoSpecialChar1', 'PASSWORD_TOO_WEAK'],
  ]) {
    const failFb = await request('/v1/auth/firebase/sign-up', {
      method: 'POST', overrides: fbEnv,
      payload: { email: 'pwuser@example.test', password: badPw, name: 'PW User' },
    })
    assert.equal(failFb.status, 400)
    assert.equal(failFb.body.error, expectedCode)
  }

  const baEnv = {
    DB, BETTER_AUTH_URL: host, BETTER_AUTH_SECRET: 'local-test-auth-secret-not-for-production',
    RESEND_API_KEY: 'local-fake-mail-key', AUTH_EMAIL_FROM: 'help@example.test',
  }
  const failBa = await app.request(host + '/api/auth/sign-up/email', {
    method: 'POST', headers: { Origin: host, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ba@example.test', password: 'weakpassword1', name: 'BA User' }),
  }, baEnv)
  assert.equal(failBa.status, 400)
  assert.equal((await failBa.json()).error, 'PASSWORD_TOO_WEAK')

  // Valid sign-up + two signed-in sessions (phone 1 + phone 2)
  const su = await request('/v1/auth/firebase/sign-up', {
    method: 'POST', overrides: fbEnv,
    payload: { email: 'pwuser@example.test', password: currentPassword, name: 'PW User' },
  })
  assert.equal(su.status, 200)

  const signIn = async pw => app.request(host + '/v1/auth/firebase/sign-in', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'pwuser@example.test', password: pw }),
  }, fbEnv)
  const token1 = (await signIn(currentPassword)).headers.get('set-auth-token')
  const token2 = (await signIn(currentPassword)).headers.get('set-auth-token')
  assert.ok(token1?.startsWith('fb_') && token2?.startsWith('fb_'))

  // Unauthenticated / weak / wrong-current / same-as-old change-password rejected
  assert.equal((await request('/v1/auth/firebase/change-password', {
    method: 'POST', overrides: fbEnv, payload: { currentPassword, newPassword: 'NewPassword2@' },
  })).status, 401)

  const weakChg = await request('/v1/auth/firebase/change-password', {
    method: 'POST', token: token1, overrides: fbEnv,
    payload: { currentPassword, newPassword: 'NoSpecialChar2' },
  })
  assert.equal(weakChg.status, 400)
  assert.equal(weakChg.body.error, 'PASSWORD_TOO_WEAK')

  const sameChg = await request('/v1/auth/firebase/change-password', {
    method: 'POST', token: token1, overrides: fbEnv,
    payload: { currentPassword, newPassword: currentPassword },
  })
  assert.equal(sameChg.status, 400)
  assert.equal(sameChg.body.error, 'PASSWORD_SAME_AS_OLD')

  const wrongChg = await request('/v1/auth/firebase/change-password', {
    method: 'POST', token: token1, overrides: fbEnv,
    payload: { currentPassword: 'WrongPassword1!', newPassword: 'NewPassword2@' },
  })
  assert.equal(wrongChg.status, 400)
  assert.equal(wrongChg.body.error, 'INVALID_CURRENT_PASSWORD')

  // Valid change-password succeeds, preserves current session (token1), revokes token2, and updates Firebase password
  const okChg = await request('/v1/auth/firebase/change-password', {
    method: 'POST', token: token1, overrides: fbEnv,
    payload: { currentPassword: 'OldPassword1!', newPassword: 'NewPassword2@' },
  })
  assert.equal(okChg.status, 200)
  assert.equal(okChg.body.updated, true)
  assert.equal(currentPassword, 'NewPassword2@')
  assert.equal((await request('/v1/customer/account', { token: token1, overrides: fbEnv })).status, 200)
  assert.equal((await request('/v1/customer/account', { token: token2, overrides: fbEnv })).status, 401)
  assert.equal((await signIn('OldPassword1!')).status, 401)
  assert.equal((await signIn('NewPassword2@')).status, 200)
})
