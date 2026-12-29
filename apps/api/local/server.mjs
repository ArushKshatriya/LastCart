import { createServer } from 'node:http'
import { randomBytes, webcrypto } from 'node:crypto'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import { app } from '../src/worker.js'
import { expireOrders } from '../src/orders.js'
import { enqueueExpiryReminders, sendPendingPush } from '../src/push.js'
import { sqliteBinding } from './sqlite.mjs'

function detectLanHost() {
  const candidates = []
  for (const group of Object.values(networkInterfaces())) {
    for (const entry of group ?? []) {
      if (entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.')) {
        candidates.push(entry.address)
      }
    }
  }
  return candidates.find(ip => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) ?? candidates[0] ?? '127.0.0.1'
}

const escapeHtml = value => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

async function localAuthSecret(secretPath) {
  if (typeof process.env.BETTER_AUTH_SECRET === 'string' && process.env.BETTER_AUTH_SECRET.length >= 32) {
    return process.env.BETTER_AUTH_SECRET
  }
  const existing = await readFile(secretPath, 'utf8').catch(() => '')
  if (existing.trim().length >= 32) return existing.trim()
  const generated = randomBytes(32).toString('hex')
  await writeFile(secretPath, generated, { mode: 0o600 })
  return generated
}

async function loadLocalEnvFile(filePath) {
  const raw = await readFile(filePath, 'utf8').catch(() => '')
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    let val = trimmed.slice(eq + 1).trim()
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1)
    }
    if (key && !(key in process.env) && val) process.env[key] = val
  }
}

globalThis.crypto ??= webcrypto
const file = relative => fileURLToPath(new URL(relative, import.meta.url))
await loadLocalEnvFile(file('../.dev.vars'))
await loadLocalEnvFile(file('../../../.env'))
await mkdir(file('../.wrangler'), { recursive: true })
const path = file('../.wrangler/preview.sqlite')
const existing = await stat(path).catch(error => {
  if (error.code !== 'ENOENT') throw error
})
const DB = sqliteBinding(path)
if (!existing) await DB.setup(file('../migrations/0001_market.sql'))
const operations = await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='notification_preferences'").first()
if (!operations) await DB.setup(file('../migrations/0002_operations.sql'))
const accounts = await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='auth_user'").first()
if (!accounts) await DB.setup(file('../migrations/0003_accounts_and_delivery.sql'))
const cleanup = await DB.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name='auth_account_cleanup'").first()
if (!cleanup) await DB.setup(file('../migrations/0004_account_cleanup.sql'))
const addressColumn = await DB.prepare("SELECT name FROM pragma_table_info('merchant_applications') WHERE name='address_json'").first()
if (!addressColumn) await DB.setup(file('../migrations/0005_merchant_address.sql'))
const billing = await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='merchant_entitlements'").first()
if (!billing) await DB.setup(file('../migrations/0006_merchant_billing.sql'))
const listingMetadata = await DB.prepare("SELECT name FROM pragma_table_info('batches') WHERE name='show_contact'").first()
if (!listingMetadata) await DB.setup(file('../migrations/0007_listing_details.sql'))
const alerts = await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='moderation_alerts'").first()
if (!alerts) await DB.setup(file('../migrations/0008_report_moderation.sql'))
const integrity = await DB.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='auth_account_cleanup'").first()
if (!integrity?.sql?.includes('merchant_credentials')) await DB.setup(file('../migrations/0009_integrity_fixes.sql'))
const improvements = await DB.prepare("SELECT name FROM pragma_table_info('orders') WHERE name='pickup_short_hash'").first()
if (!improvements) await DB.setup(file('../migrations/0010_improvements.sql'))
const secondPass = await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='merchant_billing_owners'").first()
if (!secondPass) await DB.setup(file('../migrations/0011_second_pass.sql'))
const featuresMigration = await DB.prepare("SELECT name FROM pragma_table_info('batches') WHERE name='listing_kind'").first()
if (!featuresMigration) await DB.setup(file('../migrations/0012_marketplace_features.sql'))
const ratingsMigration = await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='order_ratings'").first()
if (!ratingsMigration) await DB.setup(file('../migrations/0013_ratings_and_dietary.sql'))
const uxMigration = await DB.prepare("SELECT name FROM pragma_table_info('batches') WHERE name='created_at'").first()
if (!uxMigration) await DB.setup(file('../migrations/0014_ux_and_discovery.sql'))
const photosAndCaps = await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='batch_images'").first()
if (!photosAndCaps) await DB.setup(file('../migrations/0015_batch_photos_and_caps.sql'))
const accountProfiles = await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='account_profiles'").first()
if (!accountProfiles) await DB.setup(file('../migrations/0016_account_profiles.sql'))
const firebaseSessions = await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='account_sessions'").first()
if (!firebaseSessions) await DB.setup(file('../migrations/0017_firebase_sessions.sql'))
const autoReview = await DB.prepare("SELECT 1 FROM audit_logs WHERE event='system_auto_review_migrated' LIMIT 1").first()
if (!autoReview) await DB.setup(file('../migrations/0018_system_auto_review.sql')).catch(() => {})
const webCheckout = await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='merchant_checkout_sessions'").first()
if (!webCheckout) await DB.setup(file('../migrations/0019_web_billing_checkout.sql'))
const upiAutopay = await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='merchant_subscriptions'").first()
if (!upiAutopay) await DB.setup(file('../migrations/0020_upi_autopay_subscriptions.sql'))
const crazyFeatures = await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='craving_alerts'").first()
if (!crazyFeatures) await DB.setup(file('../migrations/0021_happy_hour_cravings.sql'))
const hhLeadCol = await DB.prepare("SELECT 1 AS ok FROM pragma_table_info('batches') WHERE name='happy_hour_lead_mins'").first()
if (!hhLeadCol) await DB.setup(file('../migrations/0022_happy_hour_lead_time.sql'))
const billingHub = await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='merchant_billing_portals'").first()
if (!billingHub) await DB.setup(file('../migrations/0023_billing_portal_hub.sql'))
const directUpi = await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='direct_upi_requests'").first()
if (!directUpi) await DB.setup(file('../migrations/0024_direct_upi_requests.sql'))
if (!existing) await DB.setup(file('../seed.sql'))
await DB.prepare("UPDATE shops SET verified=1 WHERE verified=0 AND id IN (SELECT shop_id FROM merchant_applications WHERE status='approved')").run()

const pickupSecret = process.env.PICKUP_SECRET
const merchantKey = process.env.MERCHANT_KEY ?? randomBytes(24).toString('hex')
if (!pickupSecret || pickupSecret.length < 32) {
  throw new Error('Set PICKUP_SECRET to a persistent random value at least 32 characters long before starting.')
}
const host = process.env.LASTCART_LOCAL_HOST ?? '127.0.0.1'
const port = Number(process.env.LASTCART_LOCAL_PORT ?? 8787)
const advertisedHost = host === '0.0.0.0' || host === '::' ? detectLanHost() : host
const betterAuthUrl = process.env.BETTER_AUTH_URL ?? `http://${advertisedHost}:${port}`
const betterAuthSecret = await localAuthSecret(file('../.wrangler/local-auth-secret'))
const hasFirebaseAuth = Boolean(process.env.FIREBASE_WEB_API_KEY)
const localMailboxEnabled = !hasFirebaseAuth && !process.env.RESEND_API_KEY
const recentMails = []
if (localMailboxEnabled) {
  const baseFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const target = typeof input === 'string' ? input : input?.url
    if (target === 'https://api.resend.com/emails') {
      const payload = JSON.parse(String(init?.body ?? '{}'))
      const entry = {
        id: `local-${Date.now()}-${recentMails.length + 1}`,
        to: Array.isArray(payload.to) ? payload.to.join(', ') : String(payload.to ?? ''),
        subject: String(payload.subject ?? 'LastCart email'),
        url: String(payload.text ?? ''),
        createdAt: Date.now(),
      }
      recentMails.unshift(entry)
      if (recentMails.length > 25) recentMails.pop()
      console.log(`\n[local mail] ${entry.subject}\n  To: ${entry.to}\n  Link: ${entry.url}\n`)
      return new Response(JSON.stringify({ id: entry.id }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    return baseFetch(input, init)
  }
}

const env = {
  DB,
  PICKUP_SECRET: pickupSecret,
  MERCHANT_KEY: merchantKey,
  MERCHANT_SHOP_ID: process.env.MERCHANT_SHOP_ID ?? 'thane-bakehouse',
  ...(process.env.OPERATOR_KEY && { OPERATOR_KEY: process.env.OPERATOR_KEY }),
  ...(process.env.ALLOW_TEST_RESERVATIONS === '1' && { ALLOW_TEST_RESERVATIONS: '1' }),
  ...(process.env.ENABLE_PUSH === '1' && { ENABLE_PUSH: '1' }),
  BETTER_AUTH_URL: betterAuthUrl,
  BETTER_AUTH_SECRET: betterAuthSecret,
  ...(localMailboxEnabled
    ? { RESEND_API_KEY: 'local-dev-mailbox', AUTH_EMAIL_FROM: 'LastCart Local <local@lastcart.local>' }
    : {
        ...(process.env.RESEND_API_KEY && { RESEND_API_KEY: process.env.RESEND_API_KEY }),
        ...(process.env.AUTH_EMAIL_FROM && { AUTH_EMAIL_FROM: process.env.AUTH_EMAIL_FROM }),
      }),
  ...(process.env.FIREBASE_WEB_API_KEY && { FIREBASE_WEB_API_KEY: process.env.FIREBASE_WEB_API_KEY }),
  ...(process.env.GOOGLE_CLIENT_ID && { GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID }),
  ...(process.env.GOOGLE_CLIENT_SECRET && { GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET }),
  ...(process.env.REPORT_ALERT_EMAIL && { REPORT_ALERT_EMAIL: process.env.REPORT_ALERT_EMAIL }),
}

function resolveRequestOrigin(incoming) {
  try {
    if (incoming.headers.host) return new URL(`http://${incoming.headers.host}`).origin
  } catch {}
  return betterAuthUrl
}

function renderLocalMailbox() {
  const items = recentMails.map(mail => {
    let href = ''
    try {
      const parsed = new URL(mail.url)
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') href = parsed.href
    } catch {}
    const timestamp = new Date(mail.createdAt).toLocaleTimeString('en-IN', { hour12: true })
    return `<article style="border:1px solid #2b2e26;background:#141610;border-radius:14px;padding:16px;margin-bottom:12px">
      <div style="font-size:12px;color:#9ea292;margin-bottom:4px">${escapeHtml(timestamp)} · To ${escapeHtml(mail.to)}</div>
      <h2 style="margin:0 0 10px;font-size:18px;color:#f2f1e8">${escapeHtml(mail.subject)}</h2>
      ${href ? `<a href="${escapeHtml(href)}" style="display:inline-block;padding:10px 16px;border-radius:10px;background:#c8e337;color:#080908;font-weight:700;text-decoration:none">Open verification / reset link</a>` : '<span style="color:#ff7b47">No link</span>'}
    </article>`
  }).join('')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>LastCart Local Test Inbox</title>
  <body style="background:#080908;color:#f2f1e8;font:16px system-ui;max-width:40rem;margin:2rem auto;padding:0 1rem">
  <h1 style="margin:0 0 6px;color:#c8e337">LastCart Local Test Inbox</h1>
  <p style="color:#9ea292;margin:0 0 18px">Development-only inbox capturing auth verification and password reset links sent without Resend.</p>
  <p><a href="/__local/mailbox" style="color:#c8e337">Refresh inbox</a></p>
  ${items || '<p style="color:#9ea292">No local auth emails yet. Sign up or request a reset in the app first.</p>'}
  </body></html>`
}

const server = createServer(async (incoming, outgoing) => {
  try {
    const method = incoming.method ?? 'GET'
    const headers = new Headers()
    for (const [key, value] of Object.entries(incoming.headers)) {
      if (value) headers.set(key, Array.isArray(value) ? value.join(', ') : value)
    }
    const requestOrigin = resolveRequestOrigin(incoming)
    const url = new URL(incoming.url ?? '/', requestOrigin)
    if (localMailboxEnabled && method === 'GET' && url.pathname === '/__local/mailbox') {
      outgoing.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
      outgoing.end(renderLocalMailbox())
      return
    }
    const init = { method, headers }
    if (method !== 'GET' && method !== 'HEAD') {
      const isImageUpload = method === 'PUT' && /^\/v1\/merchant\/batches\/[^/]+\/image$/.test(url.pathname)
      const maxBodyBytes = isImageUpload ? 2_100_000 : 8192
      const chunks = []
      let length = 0
      for await (const chunk of incoming) {
        length += chunk.length
        if (length > maxBodyBytes) {
          outgoing.writeHead(413, { 'Content-Type': 'application/json' }).end('{"error":"request_too_large"}')
          return
        }
        chunks.push(chunk)
      }
      init.body = Buffer.concat(chunks)
    }
    const response = await app.fetch(new Request(requestOrigin + url.pathname + url.search, init), env)
    if (localMailboxEnabled && method === 'GET' && url.pathname === '/v1/capabilities' && response.ok) {
      const body = await response.json()
      body.localMailbox = true
      const outHeaders = Object.fromEntries(response.headers)
      delete outHeaders['content-length']
      outgoing.writeHead(response.status, outHeaders)
      outgoing.end(JSON.stringify(body))
      return
    }
    outgoing.writeHead(response.status, Object.fromEntries(response.headers))
    outgoing.end(Buffer.from(await response.arrayBuffer()))
  } catch {
    if (!outgoing.headersSent) outgoing.writeHead(500, { 'Content-Type': 'application/json' })
    outgoing.end('{"error":"internal_error"}')
  }
})

server.listen(port, host, () => {
  console.log(`LastCart local API: http://${host}:${port}/health`)
  console.log(`Operator console: http://${host}:${port}/operator`)
  console.log(`Auth base URL: ${betterAuthUrl}`)
  if (localMailboxEnabled) console.log(`Local verification inbox: ${betterAuthUrl}/__local/mailbox`)
  if (!process.env.MERCHANT_KEY) console.log(`Temporary merchant key: ${merchantKey}`)
})
setInterval(() => {
  const now = Date.now()
  void expireOrders(DB, now)
    .then(() => enqueueExpiryReminders(DB, now))
    .then(() => sendPendingPush(env, now))
    .catch(() => console.error('Reservation expiry tick failed'))
}, 30_000).unref()
