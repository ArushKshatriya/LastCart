import { createServer } from 'node:http'
import { randomBytes, webcrypto } from 'node:crypto'
import { mkdir, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { app } from '../src/worker.js'
import { expireOrders } from '../src/orders.js'
import { enqueueExpiryReminders, sendPendingPush } from '../src/push.js'
import { sqliteBinding } from './sqlite.mjs'

globalThis.crypto ??= webcrypto
const file = relative => fileURLToPath(new URL(relative, import.meta.url))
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
if (!existing) await DB.setup(file('../seed.sql'))

const pickupSecret = process.env.PICKUP_SECRET
const merchantKey = process.env.MERCHANT_KEY ?? randomBytes(24).toString('hex')
if (!pickupSecret || pickupSecret.length < 32) {
  throw new Error('Set PICKUP_SECRET to a persistent random value at least 32 characters long before starting.')
}
const host = process.env.LASTCART_LOCAL_HOST ?? '127.0.0.1'
const port = Number(process.env.LASTCART_LOCAL_PORT ?? 8787)
const env = {
  DB,
  PICKUP_SECRET: pickupSecret,
  MERCHANT_KEY: merchantKey,
  MERCHANT_SHOP_ID: process.env.MERCHANT_SHOP_ID ?? 'thane-bakehouse',
  ...(process.env.OPERATOR_KEY && { OPERATOR_KEY: process.env.OPERATOR_KEY }),
  ...(process.env.ALLOW_TEST_RESERVATIONS === '1' && { ALLOW_TEST_RESERVATIONS: '1' }),
  ...(process.env.ENABLE_PUSH === '1' && { ENABLE_PUSH: '1' }),
  ...(process.env.BETTER_AUTH_URL && { BETTER_AUTH_URL: process.env.BETTER_AUTH_URL }),
  ...(process.env.BETTER_AUTH_SECRET && { BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET }),
  ...(process.env.RESEND_API_KEY && { RESEND_API_KEY: process.env.RESEND_API_KEY }),
  ...(process.env.AUTH_EMAIL_FROM && { AUTH_EMAIL_FROM: process.env.AUTH_EMAIL_FROM }),
  ...(process.env.REPORT_ALERT_EMAIL && { REPORT_ALERT_EMAIL: process.env.REPORT_ALERT_EMAIL }),
}

const server = createServer(async (incoming, outgoing) => {
  try {
    const method = incoming.method ?? 'GET'
    const headers = new Headers()
    for (const [key, value] of Object.entries(incoming.headers)) {
      if (value) headers.set(key, Array.isArray(value) ? value.join(', ') : value)
    }
    const init = { method, headers }
    if (method !== 'GET' && method !== 'HEAD') {
      const chunks = []
      let length = 0
      for await (const chunk of incoming) {
        length += chunk.length
        if (length > 8192) {
          outgoing.writeHead(413, { 'Content-Type': 'application/json' }).end('{"error":"request_too_large"}')
          return
        }
        chunks.push(chunk)
      }
      init.body = Buffer.concat(chunks)
    }
    const url = new URL(incoming.url ?? '/', 'http://localhost')
    const response = await app.fetch(new Request('http://localhost' + url.pathname + url.search, init), env)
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
  if (!process.env.MERCHANT_KEY) console.log(`Temporary merchant key: ${merchantKey}`)
})
setInterval(() => {
  const now = Date.now()
  void expireOrders(DB, now)
    .then(() => enqueueExpiryReminders(DB, now))
    .then(() => sendPendingPush(env, now))
    .catch(() => console.error('Reservation expiry tick failed'))
}, 30_000).unref()
