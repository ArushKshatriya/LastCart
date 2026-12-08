import { uploadImage, validImageKey } from './images.js'
import { clientAddress, discoveryResponse, limit } from './platform.js'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { listDeals, localities } from './catalog.js'
import { digest, equalSecrets, sessionToken } from './crypto.js'
import { createBatch, listingSchema, suspendBatch } from './merchant.js'
import { merchantPage } from './merchant-page.js'
import { expireOrders, getOrder, placeOrder } from './orders.js'

const app = new Hono()
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/)
const hex = z.string().regex(/^[0-9a-f]{64}$/)
const strongSecret = value => typeof value === 'string' && value.length >= 32

const filtersSchema = z.object({
  locality: z.enum(localities),
  q: z.string().max(100).default(''),
  category: z.enum(['Bakery', 'Produce', 'Dairy', 'Pantry']).optional(),
  sort: z.enum(['nearby', 'price', 'discount']).default('nearby'),
  radius: z.coerce.number().min(0.1).max(100).default(100),
  minDiscount: z.coerce.number().int().min(0).max(100).default(0),
  limit: z.coerce.number().int().min(1).max(50).default(24),
  cursor: z.string().max(150).transform((raw, context) => {
    try { return JSON.parse(raw) } catch {
      context.addIssue({ code: 'custom', message: 'Invalid cursor' })
      return z.NEVER
    }
  }).pipe(z.tuple([z.number(), id])).optional(),
})

const reservationSchema = z.object({
  shopId: id,
  items: z.array(z.object({ batchId: id, quantity: z.number().int().min(1).max(99) })).min(1).max(20),
}).refine(data => new Set(data.items.map(item => item.batchId)).size === data.items.length)

const fail = (c, status, error) => c.json({ error }, status)
const bearer = c => (c.req.header('Authorization') ?? '').match(/^Bearer ([^ ]{1,256})$/i)?.[1] ?? ''
const json = async (c, schema) => schema.safeParse(await c.req.json().catch(() => null))
const db = c => c.env.DB

const smallBody = bodyLimit({ maxSize: 8192, onError: c => fail(c, 413, 'request_too_large') })
app.use('*', (c, next) => c.req.method === 'PUT' && c.req.path.endsWith('/image') ? next() : smallBody(c, next))
app.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store')
  c.header('X-Content-Type-Options', 'nosniff')
  await next()
})
app.onError((_error, c) => {
  console.error(JSON.stringify({ event: 'api_failure', method: c.req.method, trace: c.req.header('CF-Ray') }))
  return fail(c, 500, 'internal_error')
})
app.notFound(c => fail(c, 404, 'not_found'))
app.get('/health', c => c.json({ ok: true }))
app.get('/merchant', c => {
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Content-Security-Policy', "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; connect-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'")
  return c.html(merchantPage)
})

app.get('/v1/deals', async c => {
  const filters = filtersSchema.safeParse(c.req.query())
  if (!filters.success) return fail(c, 400, 'invalid_filters')
  return discoveryResponse(c, c.req.query(), () => listDeals(db(c), filters.data))
})

app.post('/v1/sessions/guest', async c => {
  const capped = await limit(c, 'SIGNUP_LIMIT', clientAddress(c))
  if (capped) return capped
  const token = sessionToken()
  const user = crypto.randomUUID()
  const now = Date.now()
  const expiresAt = now + 30 * 86_400_000
  await db(c).batch([
    db(c).prepare('INSERT INTO users VALUES(?,?)').bind(user, now),
    db(c).prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await digest(token), user, expiresAt),
  ])
  return c.json({ token, expiresAt }, 201)
})

async function customer(c, next) {
  const token = hex.safeParse(bearer(c))
  if (!token.success) return fail(c, 401, 'sign_in_required')
  const session = await db(c).prepare('SELECT user_id FROM sessions WHERE token_hash=? AND expires_at>?')
    .bind(await digest(token.data), Date.now()).first()
  if (!session) return fail(c, 401, 'session_expired')
  if (!strongSecret(c.env.PICKUP_SECRET)) return fail(c, 503, 'pickup_not_configured')
  c.set('user', session.user_id)
  await next()
}

app.use('/v1/reservations', customer)
app.use('/v1/reservations/*', customer)
app.post('/v1/reservations', async c => {
  const capped = await limit(c, 'BOOKING_LIMIT', c.get('user'))
  if (capped) return capped
  const request = await json(c, reservationSchema)
  const key = id.safeParse(c.req.header('Idempotency-Key'))
  if (!request.success || !key.success) return fail(c, 400, 'invalid_reservation')
  const result = await placeOrder(db(c), c.get('user'), key.data, request.data, c.env.PICKUP_SECRET)
  return c.json(result.body, result.status)
})

app.get('/v1/reservations', async c => {
  const { results } = await db(c).prepare('SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 30')
    .bind(c.get('user')).all()
  return c.json({ items: await Promise.all(results.map(row => getOrder(db(c), row, c.env.PICKUP_SECRET))) })
})

app.get('/v1/reservations/:id', async c => {
  const row = await db(c).prepare('SELECT * FROM orders WHERE id=? AND user_id=?')
    .bind(c.req.param('id'), c.get('user')).first()
  if (!row) return fail(c, 404, 'reservation_not_found')
  return c.json(await getOrder(db(c), row, c.env.PICKUP_SECRET))
})

app.post('/v1/reservations/:id/cancel', async c => {
  const params = [c.req.param('id'), c.get('user')]
  const now = Date.now()
  const row = await db(c).prepare(`
    UPDATE orders SET status=CASE WHEN expires_at<=? THEN 'expired' ELSE 'cancelled' END
    WHERE id=? AND user_id=? AND status='reserved' RETURNING *
  `).bind(now, ...params).first() ?? await db(c).prepare('SELECT * FROM orders WHERE id=? AND user_id=?').bind(...params).first()
  if (!row) return fail(c, 404, 'reservation_not_found')
  if (row.status === 'collected') return fail(c, 409, 'already_collected')
  return c.json(await getOrder(db(c), row, c.env.PICKUP_SECRET, now))
})

app.use('/v1/customer/*', customer)
app.get('/v1/customer/preferences', async c => {
  const row = await db(c).prepare('SELECT pickup_updates FROM notification_preferences WHERE user_id=?')
    .bind(c.get('user')).first()
  return c.json({ pickupUpdates: row ? Boolean(row.pickup_updates) : true })
})
app.patch('/v1/customer/preferences', async c => {
  const request = await json(c, z.object({ pickupUpdates: z.boolean() }))
  if (!request.success) return fail(c, 400, 'invalid_preferences')
  await db(c).prepare(`
    INSERT INTO notification_preferences VALUES(?,?)
    ON CONFLICT(user_id) DO UPDATE SET pickup_updates=excluded.pickup_updates
  `).bind(c.get('user'), Number(request.data.pickupUpdates)).run()
  return c.json(request.data)
})
app.get('/v1/customer/notifications', async c => {
  const { results } = await db(c).prepare(`
    SELECT order_id AS orderId,event,created_at AS createdAt FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 30
  `).bind(c.get('user')).all()
  return c.json({ items: results })
})
app.post('/v1/customer/reports', async c => {
  const request = await json(c, z.object({
    batchId: id,
    reason: z.enum(['date_mismatch','unsafe_product','listing_inaccurate','other']),
    details: z.string().trim().max(500).default(''),
  }))
  if (!request.success) return fail(c, 400, 'invalid_report')
  const batch = await db(c).prepare('SELECT id FROM batches WHERE id=?').bind(request.data.batchId).first()
  if (!batch) return fail(c, 404, 'batch_not_found')
  const reportId = crypto.randomUUID()
  const result = await db(c).prepare(`
    INSERT INTO customer_reports VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,batch_id,reason) DO NOTHING RETURNING id
  `).bind(reportId, c.get('user'), batch.id, request.data.reason, request.data.details, Date.now()).first()
  return c.json({ received: true }, result ? 201 : 200)
})

app.get('/v1/images/:batch/:image', async c => {
  const key = `batch/${c.req.param('batch')}/${c.req.param('image')}`
  if (!c.env.IMAGES || !validImageKey(key)) return fail(c, 404, 'image_not_found')
  const object = await c.env.IMAGES.get(key)
  if (!object) return fail(c, 404, 'image_not_found')
  const contentType = key.endsWith('.png') ? 'image/png' : 'image/jpeg'
  return c.body(object.body, 200, { 'Content-Type': contentType, 'Cache-Control': 'public,max-age=86400,immutable' })
})

app.post('/v1/operator/merchant-access', async c => {
  const capped = await limit(c, 'MERCHANT_LIMIT', clientAddress(c))
  if (capped) return capped
  if (!strongSecret(c.env.OPERATOR_KEY) || !await equalSecrets(bearer(c), c.env.OPERATOR_KEY)) {
    return fail(c, 401, 'operator_required')
  }
  const request = await json(c, z.object({ shopId: id, label: z.string().trim().min(2).max(60) }))
  if (!request.success) return fail(c, 400, 'invalid_access_request')
  const shop = await db(c).prepare('SELECT id FROM shops WHERE id=? AND verified=1').bind(request.data.shopId).first()
  if (!shop) return fail(c, 404, 'verified_shop_required')
  const accessKey = sessionToken()
  await db(c).prepare('INSERT INTO merchant_credentials VALUES(?,?,?,?,NULL)')
    .bind(await digest(accessKey), shop.id, request.data.label, Date.now()).run()
  return c.json({ accessKey, shopId: shop.id }, 201)
})

app.use('/v1/merchant/*', async (c, next) => {
  const cap = await limit(c, 'MERCHANT_LIMIT', clientAddress(c))
  if (cap) return cap
  const token = bearer(c)
  const entry = hex.safeParse(token).success && await db(c).prepare(`
    SELECT m.shop_id FROM merchant_credentials m JOIN shops s ON s.id=m.shop_id
    WHERE m.key_hash=? AND m.revoked_at IS NULL AND s.verified=1
  `).bind(await digest(token)).first()
  if (entry) c.set('shop', entry.shop_id)
  else if (strongSecret(c.env.MERCHANT_KEY) && c.env.MERCHANT_SHOP_ID && await equalSecrets(token, c.env.MERCHANT_KEY)) {
    c.set('shop', c.env.MERCHANT_SHOP_ID)
  } else return fail(c, 401, 'merchant_required')
  await next()
})

app.get('/v1/merchant/batches', async c => {
  const { results } = await db(c).prepare(`
    SELECT b.id, p.name, b.stock, b.price_paise AS pricePaise, b.pickup_until AS pickupUntil, b.suspended
    FROM batches b JOIN products p ON p.id=b.product_id WHERE b.shop_id=? ORDER BY b.pickup_until LIMIT 100
  `).bind(c.get('shop')).all()
  return c.json({ items: results })
})

app.post('/v1/merchant/batches', async c => {
  const validated = await json(c, listingSchema)
  if (!validated.success || validated.data.pickupUntil <= Date.now()) return fail(c, 400, 'invalid_batch')
  const shop = await db(c).prepare('SELECT id,name,locality FROM shops WHERE id=? AND verified=1')
    .bind(c.get('shop')).first()
  if (!shop) return fail(c, 403, 'shop_unverified')
  return c.json(await createBatch(db(c), shop, validated.data), 201)
})

app.post('/v1/merchant/batches/:id/suspend', async c => {
  const row = await suspendBatch(db(c), c.req.param('id'), c.get('shop'), Date.now())
  return row ? c.json(row) : fail(c, 404, 'batch_not_found')
})

app.patch('/v1/merchant/batches/:id', async c => {
  const input = await json(c, z.object({ delta: z.number().int().min(-999).max(999) }))
  if (!input.success) return fail(c, 400, 'invalid_stock_change')
  const { delta } = input.data
  const row = await db(c).prepare(`
    UPDATE batches SET stock=stock+? WHERE id=? AND shop_id=? AND stock+?>=0
    RETURNING id,stock
  `).bind(delta, c.req.param('id'), c.get('shop'), delta).first()
  return row ? c.json(row) : fail(c, 409, 'batch_unavailable')
})

app.put('/v1/merchant/batches/:id/image', async c => {
  if (!c.env.IMAGES) return fail(c, 503, 'images_not_configured')
  const previous = await db(c).prepare('SELECT image_key FROM batches WHERE id=? AND shop_id=?')
    .bind(c.req.param('id'), c.get('shop')).first()
  if (!previous) return fail(c, 404, 'batch_not_found')
  const key = await uploadImage(c.env.IMAGES, c.req.raw, c.req.param('id'))
  if (!key) return fail(c, 400, 'invalid_image')
  const updated = await db(c).prepare(`
    UPDATE batches SET image_key=? WHERE id=? AND shop_id=? AND image_key IS ? RETURNING id
  `).bind(key, c.req.param('id'), c.get('shop'), previous.image_key).first()
  if (!updated) {
    await c.env.IMAGES.delete(key)
    return fail(c, 409, 'image_changed')
  }
  if (previous.image_key) await c.env.IMAGES.delete(previous.image_key).catch(() => {})
  return c.json({ uploaded: true })
})

app.post('/v1/merchant/pickups/redeem', async c => {
  const request = await json(c, z.object({ code: hex }))
  if (!request.success) return fail(c, 400, 'invalid_pickup_code')
  const now = Date.now()
  const row = await db(c).prepare(`
    UPDATE orders SET status='collected'
    WHERE pickup_hash=? AND shop_id=? AND status='reserved' AND expires_at>?
      AND NOT EXISTS (SELECT 1 FROM order_items i JOIN batches b ON b.id=i.batch_id
        JOIN shops s ON s.id=b.shop_id WHERE i.order_id=orders.id
        AND (b.suspended=1 OR b.pickup_until<=? OR s.verified<>1))
    RETURNING id,status
  `).bind(await digest(request.data.code), c.get('shop'), now, now).first()
  return row ? c.json(row) : fail(c, 409, 'pickup_unavailable')
})

export { app }
export default {
  fetch: app.fetch,
  scheduled(_event, env, context) { context.waitUntil(expireOrders(env.DB)) },
}
