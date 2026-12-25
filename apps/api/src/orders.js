import { formatShopAddress, parseShopTimings } from '@lastcart/shared'
import { digest, pickupShortCode, pickupToken, shortCodeHash } from './crypto.js'

export const expireOrders = (db, now = Date.now()) => db.prepare(
  "UPDATE orders SET status='expired' WHERE status='reserved' AND expires_at<=?"
).bind(now).run()

const byKey = (db, user, key) => db.prepare(
  'SELECT * FROM orders WHERE user_id=? AND idempotency_key=?'
).bind(user, key).first()

export async function getOrder(db, row, secret, now = Date.now()) {
  const status = row.status === 'reserved' && row.expires_at <= now ? 'expired' : row.status
  const [{ results: items }, shop, ratingRow] = await Promise.all([
    db.prepare(`
      SELECT i.batch_id AS batchId, p.name, p.art, i.quantity, i.price_paise AS pricePaise,
        i.original_paise AS originalPaise, b.listing_kind AS listingKind, b.pickup_from AS pickupFrom, b.pickup_until AS pickupUntil
      FROM order_items i
      JOIN batches b ON b.id=i.batch_id JOIN products p ON p.id=b.product_id
      WHERE i.order_id=? ORDER BY i.batch_id
    `).bind(row.id).all(),
    db.prepare(`
      SELECT s.name, s.locality, s.latitude, s.longitude,
        (SELECT a.address_json FROM merchant_applications a WHERE a.shop_id=s.id ORDER BY a.created_at,a.id LIMIT 1) AS addressJson,
        CASE WHEN EXISTS (
          SELECT 1 FROM order_items oi JOIN batches b ON b.id=oi.batch_id WHERE oi.order_id=? AND b.show_contact=1
        ) THEN (SELECT a.phone FROM merchant_applications a WHERE a.shop_id=s.id ORDER BY a.created_at,a.id LIMIT 1) END AS shopPhone
      FROM shops s WHERE s.id=?
    `).bind(row.id, row.shop_id).first(),
    status === 'collected' ? db.prepare(
      'SELECT thumb, tags_json AS tagsJson, created_at AS createdAt FROM order_ratings WHERE order_id=?'
    ).bind(row.id).first() : Promise.resolve(null),
  ])
  const rating = ratingRow ? {
    thumb: ratingRow.thumb,
    tags: (() => { try { return JSON.parse(ratingRow.tagsJson) } catch { return [] } })(),
    createdAt: ratingRow.createdAt,
  } : null
  const totalPaise = items.reduce((total, item) => total + item.pricePaise * item.quantity, 0)
  const totalOriginalPaise = items.reduce((total, item) => total + item.originalPaise * item.quantity, 0)
  const timings = parseShopTimings(shop?.addressJson)
  return {
    id: row.id, shopId: row.shop_id,
    shopName: shop?.name ?? 'Local shop',
    shopLocality: shop?.locality ?? '',
    shopLatitude: shop?.latitude ?? null,
    shopLongitude: shop?.longitude ?? null,
    shopAddress: formatShopAddress(shop?.addressJson),
    shopOpenTime: timings.openTime,
    shopCloseTime: timings.closeTime,
    ...(shop?.shopPhone ? { shopPhone: shop.shopPhone } : {}),
    status, createdAt: row.created_at, expiresAt: row.expires_at, items,
    totalPaise,
    savingsPaise: Math.max(0, totalOriginalPaise - totalPaise),
    ...(status === 'collected' ? { rating } : {}),
    ...(status === 'reserved' ? {
      pickupCode: await pickupToken(secret, row.id),
      pickupShortCode: await pickupShortCode(secret, row.id),
    } : {}),
  }
}

export async function placeOrder(db, user, key, request, secret, now = Date.now()) {
  const items = [...request.items].sort((a, b) => a.batchId.localeCompare(b.batchId))
  const requestHash = await digest(JSON.stringify([request.shopId, items.map(item => [item.batchId, item.quantity])]))
  async function replay(row) {
    return row.request_hash === requestHash
      ? { status: 200, body: await getOrder(db, row, secret, now) }
      : { status: 409, body: { error: 'idempotency_conflict' } }
  }
  const existing = await byKey(db, user, key)
  if (existing) return replay(existing)
  const id = crypto.randomUUID()
  const hash = await digest(await pickupToken(secret, id))
  const shortHash = await shortCodeHash(request.shopId, await pickupShortCode(secret, id))
  const expiresAt = now + 15 * 60_000
  const insertOrder = db.prepare(`
    INSERT INTO orders(id,user_id,shop_id,idempotency_key,request_hash,created_at,expires_at,pickup_hash,pickup_short_hash)
    VALUES(?,?,?,?,?,?,?,?,?)
  `).bind(id, user, request.shopId, key, requestHash, now, expiresAt, hash, shortHash)
  const insertItems = items.map(item => db.prepare(`
    INSERT INTO order_items(order_id,batch_id,quantity,price_paise,original_paise)
    VALUES(?,?,?,
      (SELECT b.price_paise FROM batches b JOIN shops s ON s.id=b.shop_id WHERE b.id=? AND b.moderation_status='approved' AND s.verified=1),
      (SELECT b.original_paise FROM batches b JOIN shops s ON s.id=b.shop_id WHERE b.id=? AND b.moderation_status='approved' AND s.verified=1))
  `).bind(id, item.batchId, item.quantity, item.batchId, item.batchId))
  try {
    await db.batch([
      db.prepare("UPDATE orders SET status='expired' WHERE shop_id=? AND status='reserved' AND expires_at<=?")
        .bind(request.shopId, now),
      insertOrder,
      ...insertItems,
    ])
  } catch (error) {
    const retried = await byKey(db, user, key)
    if (retried) return replay(retried)
    if (/active_hold_limit/i.test(String(error))) {
      return { status: 409, body: { error: 'active_hold_limit' } }
    }
    if (/stock_unavailable|NOT NULL constraint failed: order_items|FOREIGN KEY constraint failed/i.test(String(error))) {
      return { status: 409, body: { error: 'stock_unavailable' } }
    }
    throw error
  }
  return {
    status: 201,
    body: await getOrder(db, { id, shop_id: request.shopId, status: 'reserved', created_at: now, expires_at: expiresAt }, secret, now),
  }
}
