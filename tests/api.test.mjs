import { sendModerationAlerts } from '../apps/api/src/report-alerts.js'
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
  await DB.setup('apps/api/migrations/0001_market.sql', 'apps/api/migrations/0002_operations.sql', 'apps/api/migrations/0003_accounts_and_delivery.sql', 'apps/api/migrations/0004_account_cleanup.sql', 'apps/api/migrations/0005_merchant_address.sql', 'apps/api/migrations/0006_merchant_billing.sql', 'apps/api/migrations/0007_listing_details.sql', 'apps/api/migrations/0008_report_moderation.sql', 'apps/api/migrations/0009_auth_email_budget.sql', 'apps/api/seed.sql')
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

test('Google OAuth grants a session only after the provider callback', async t => {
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

  const claims = Buffer.from(JSON.stringify({
    sub: 'mock-google-user', email: 'google@example.test', email_verified: true, name: 'Google Test User',
  })).toString('base64url')
  const header = Buffer.from('{"alg":"RS256","typ":"JWT"}').toString('base64url')
  t.mock.method(globalThis, 'fetch', async input => {
    assert.equal(String(input instanceof Request ? input.url : input), 'https://oauth2.googleapis.com/token')
    return Response.json({ access_token: 'mock-google-access', id_token: `${header}.${claims}.dGVzdA` })
  })
  const callback = new URL(url.searchParams.get('redirect_uri'))
  callback.searchParams.set('state', url.searchParams.get('state'))
  callback.searchParams.set('code', 'mock-google-code')
  const cookies = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  const finished = await app.request(callback.href, { headers: { Cookie: cookies } }, env)
  assert.equal(new URL(finished.headers.get('location'), host).pathname, '/merchant')
  const sessionCookie = finished.headers.getSetCookie().find(value => value.includes('session_token='))?.split(';')[0]
  assert.ok(sessionCookie)
  const profile = await app.request(host + '/v1/customer/account', {
    headers: { Cookie: sessionCookie, 'X-LastCart-Session': '1' },
  }, env)
  assert.equal(profile.status, 200)
  assert.equal((await profile.json()).email, 'google@example.test')
})

for (const provider of ['resend', 'brevo']) {
  test(`email account lifecycle via ${provider}`, async t => {
    const { DB } = await fixture(t)
    const host = 'https://lastcart.example.test'
    const env = {
      DB,
      BETTER_AUTH_URL: host,
      BETTER_AUTH_SECRET: 'local-test-auth-secret-not-for-production',
      RESEND_API_KEY: 'local-fake-mail-key',
      AUTH_EMAIL_FROM: 'help@example.test',
      ...(provider === 'brevo' && { BREVO_API_KEY: 'test-brevo-key', BREVO_SENDER_EMAIL: 'sender@example.test' }),
    }
    let verification
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      const message = JSON.parse(options.body)
      if (provider === 'brevo') {
        assert.equal(String(url), 'https://api.brevo.com/v3/smtp/email')
        assert.equal(options.headers['api-key'], env.BREVO_API_KEY)
        assert.deepEqual(message.sender, { name: 'LastCart', email: env.BREVO_SENDER_EMAIL })
        assert.deepEqual(message.to, [{ email: login.email }])
        verification = message.textContent
      } else {
        assert.equal(String(url), 'https://api.resend.com/emails')
        assert.deepEqual(message.to, [login.email])
        verification = message.text
      }
      return Response.json({ id: 'test-message' })
    })
    const post = (path, body, extraHeaders = {}) => app.request(host + path, {
      method: 'POST',
      headers: { Origin: host, 'Content-Type': 'application/json', ...extraHeaders },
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

    verification = undefined
    const resetPage = host + '/account/reset'
    assert.equal((await post('/api/auth/request-password-reset', { email: login.email, redirectTo: resetPage })).status, 200)
    const resetLink = new URL(verification)
    assert.equal(resetLink.origin + resetLink.pathname, resetPage)
    const resetToken = resetLink.searchParams.get('token')
    assert.ok(resetToken)
    const updated = { ...login, password: 'newpass!' }
    const reset = { token: resetToken, newPassword: updated.password }
    assert.equal((await post('/api/auth/reset-password', reset)).status, 200)
    assert.equal((await post('/api/auth/reset-password', reset)).status, 400)
    const account = bearer => app.request(host + '/v1/customer/account', {
      headers: { Authorization: `Bearer ${bearer}` },
    }, env)
    assert.equal((await account(token)).status, 401)
    assert.equal((await post('/api/auth/sign-in/email', login)).status, 401)
    const newSession = await post('/api/auth/sign-in/email', updated)
    assert.equal(newSession.status, 200)
    const newToken = newSession.headers.get('set-auth-token')
    assert.ok(newToken)
    assert.equal((await account(newToken)).status, 200)
    assert.equal((await post('/api/auth/sign-out', {}, { Authorization: `Bearer ${newToken}` })).status, 200)
    assert.equal((await account(newToken)).status, 401)
  })
}

test('Brevo pauses account email requests after the daily budget is spent', async t => {
  const { DB } = await fixture(t)
  const host = 'https://lastcart.example.test'
  const env = {
    DB, BETTER_AUTH_URL: host, BETTER_AUTH_SECRET: 'local-test-auth-secret-not-for-production',
    BREVO_API_KEY: 'test-brevo-key', BREVO_SENDER_EMAIL: 'sender@example.test',
  }
  const { claimEmailAttempt } = await import('../apps/api/src/auth-email-budget.js')
  await DB.prepare("INSERT INTO auth_email_budget VALUES (date('now'), 299)").run()
  const slots = await Promise.all([claimEmailAttempt(DB), claimEmailAttempt(DB)])
  assert.equal(slots.filter(Boolean).length, 1)
  for (const path of ['sign-up/email', 'send-verification-email', 'request-password-reset']) {
    const response = await app.request(host + '/api/auth/' + path, {
      method: 'POST', headers: { Origin: host, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'sample@example.test' }),
    }, env)
    assert.equal(response.status, 503)
    assert.deepEqual(await response.json(), { error: 'AUTH_EMAIL_PAUSED' })
  }
})

test('Firebase email requires verification before issuing a LastCart session', async t => {
  const { DB } = await fixture(t)
  const host = 'https://lastcart.example.test'
  const env = { DB, BETTER_AUTH_URL: host, BETTER_AUTH_SECRET: pickupSecret, FIREBASE_WEB_API_KEY: 'test-key' }
  const email = 'firebase@example.test'
  let verified = false
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url, input) => {
    const endpoint = new URL(url)
    assert.equal(endpoint.hostname, 'identitytoolkit.googleapis.com')
    assert.equal(endpoint.searchParams.get('key'), 'test-key')
    const fields = JSON.parse(input.body)
    switch (endpoint.pathname.split(':')[1]) {
      case 'signUp':
      case 'signInWithPassword':
        assert.equal(fields.email, email)
        return Response.json({ idToken: 'firebase-id-token' })
      case 'update':
      case 'delete':
        return Response.json({})
      case 'sendOobCode':
        sent.push(fields)
        return Response.json({})
      case 'lookup':
        assert.equal(fields.idToken, 'firebase-id-token')
        return Response.json({ users: [{ localId: 'firebase-test-uid', email, emailVerified: verified }] })
      default:
        throw new Error('Unexpected Firebase endpoint')
    }
  })
  const post = (path, body, token) => app.request(host + '/api/auth/' + path, {
    method: 'POST',
    headers: { Origin: host, 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: JSON.stringify(body),
  }, env)
  const credentials = { email, password: 'firebase123' }
  const signup = await post('sign-up/email', { ...credentials, name: 'Firebase Test' })
  assert.equal(signup.status, 200, await signup.clone().text())
  const blocked = await post('sign-in/email', credentials)
  assert.equal(blocked.status, 403)
  assert.equal((await blocked.json()).code, 'EMAIL_NOT_VERIFIED')
  assert.equal((await post('send-verification-email', credentials)).status, 200)
  assert.equal((await post('request-password-reset', { email })).status, 200)
  assert.deepEqual(sent.map(item => item.requestType), ['VERIFY_EMAIL', 'VERIFY_EMAIL', 'PASSWORD_RESET'])
  assert.equal(sent[2].email, email)
  verified = true
  const loggedIn = await post('sign-in/email', credentials)
  assert.equal(loggedIn.status, 200, await loggedIn.clone().text())
  const token = loggedIn.headers.get('set-auth-token')
  assert.ok(token)
  const account = () => app.request(host + '/v1/customer/account', { headers: { Authorization: 'Bearer ' + token } }, env)
  assert.equal((await (await account()).json()).email, email)
  assert.equal((await post('delete-user', { password: credentials.password }, token)).status, 200)
  assert.equal((await account()).status, 401)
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
  assert.equal((await submit({ ...payload, pricePaise: 1720 })).body.error, 'discount_too_low')
  const blocked = await submit({ ...payload, notes: 'Pistol ammunition' })
  assert.equal(blocked.status, 422)
  const results = await Promise.all(Array.from({ length: 4 }, () => submit({ ...payload, pricePaise: 1719 })))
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

test('only two distinct verified reports with the same reason hide a listing and queue one email', async t => {
  const { request, DB, guest } = await fixture(t)
  const token = await guest()
  const reports = '/v1/customer/reports'
  assert.equal((await request(reports, { method: 'POST', token, payload: { batchId: 'local-1', reason: 'listing_inaccurate' } })).status, 400)
  assert.equal((await request(reports, { method: 'POST', token, payload: { batchId: 'local-1', reason: 'item_damaged' } })).status, 403)
  for (const user of ['auth_first','auth_second','guest-third']) {
    await DB.prepare('INSERT INTO users VALUES(?,?)').bind(user, Date.now()).run()
  }
  const report = (user, reason) => DB.prepare(`
    INSERT INTO customer_reports(id,user_id,batch_id,reason,details,created_at,target)
    VALUES(?,?,'local-1',?,?,?,'item') ON CONFLICT(user_id,batch_id,reason) DO NOTHING
  `).bind(crypto.randomUUID(), user, reason, 'Shop explanation', Date.now()).run()
  await report('auth_first', 'item_damaged')
  await report('auth_first', 'item_damaged')
  await report('auth_second', 'wrong_price')
  await report('guest-third', 'item_damaged')
  const browse = () => request('/v1/deals?locality=Thane%20West&q=sourdough')
  assert.equal((await browse()).body.items.length, 1)
  await report('auth_second', 'item_damaged')
  assert.deepEqual((await browse()).body.items, [])
  let deliveryCount = 0
  const deliver = async (_url, options) => {
    deliveryCount++
    assert.equal(options.headers['Idempotency-Key'], 'listing-hidden-local-1')
    const body = JSON.parse(options.body)
    assert.deepEqual(body.to, ['moderator@example.test'])
    assert.match(body.text, /Item damaged/)
    return new Response('{}')
  }
  const env = { DB, RESEND_API_KEY: 'test-key', AUTH_EMAIL_FROM: 'test@example.test', REPORT_ALERT_EMAIL: 'moderator@example.test' }
  await sendModerationAlerts(env, deliver)
  await sendModerationAlerts(env, deliver)
  assert.equal(deliveryCount, 1)
})
