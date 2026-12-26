import { allDietaryIds, hasDietaryConflict, hasRequiredDietaryTag } from '@lastcart/shared'
import { z } from 'zod'
import { pickupShortCode } from './crypto.js'
import { expireOrders } from './orders.js'

const maxFutureMs = 5 * 366 * 86_400_000
const dietaryEnum = z.enum(allDietaryIds)

export const listingSchema = z.object({
  name: z.string().trim().min(2).max(90),
  brand: z.string().trim().max(60).default(''),
  description: z.string().trim().max(420).default(''),
  notes: z.string().trim().max(220).default(''),
  showContact: z.boolean().default(false),
  listingKind: z.enum(['item', 'surprise_bag']).default('item'),
  dietary: z.array(dietaryEnum).max(allDietaryIds.length).default([]).transform(list => [...new Set(list)]),
  happyHourEnabled: z.boolean().default(false),
  happyHourExtraPct: z.number().int().min(15).max(50).default(15),
  happyHourLeadMins: z.number().int().min(15).max(2880).default(60),
  category: z.enum(['Bakery', 'Produce', 'Dairy', 'Pantry', 'Other']),
  pricePaise: z.number().int().min(1).max(1_000_000),
  originalPaise: z.number().int().min(1).max(1_000_000),
  stock: z.number().int().min(1).max(9999),
  dateType: z.enum(['Best before', 'Use by']),
  dateAt: z.number().int().positive(),
  pickupFrom: z.number().int().positive().optional(),
  pickupUntil: z.number().int().positive(),
}).refine(item => item.originalPaise >= item.pricePaise
  && item.dateAt >= item.pickupUntil
  && (item.pickupFrom === undefined || item.pickupFrom < item.pickupUntil)
  && hasRequiredDietaryTag(item.dietary)
  && !hasDietaryConflict(item.dietary)
  && item.dateAt <= Date.now() + maxFutureMs
  && item.pickupUntil <= Date.now() + maxFutureMs)

const artwork = { Bakery: 'bread', Produce: 'leaf', Dairy: 'milk', Pantry: 'pasta', Other: 'bag' }

function listingArt({ name, category, listingKind }) {
  if (listingKind === 'surprise_bag') return 'bag'
  if (/lychee|litchi|lichi|fruit|berr|strawberr|blueberr|apple|mango|aam|grape|angoor|banana|kela|orange|lemon|lime|melon|watermelon|pineapple|guava|pomegranate|anar|papaya|chikoo|kiwi|pear|peach|plum/i.test(name)) {
    return 'fruit'
  }
  if (/spinach|palak|kale|lettuce|methi|coriander|mint|greens|herb|tomato|potato|onion|carrot|capsicum|cucumber|okra|bhindi|eggplant|brinjal|broccoli|gobi|cabbage|veggie|vegetable/i.test(name)) {
    return 'leaf'
  }
  if (/milk|doodh|paneer|cheese|butter|ghee|curd|dahi|yogurt|lassi|dairy|egg/i.test(name)) {
    return 'milk'
  }
  if (/croissant|puff|patty|pastry|cake|muffin|donut|doughnut|brownie|cookie|biscuit/i.test(name)) {
    return 'croissant'
  }
  if (/bread|loaf|sourdough|baguette|focaccia|bun|pav|toast|bagel|roti|naan|paratha/i.test(name)) {
    return 'bread'
  }
  if (/pasta|penne|noodle|rice|chawal|dal|lentil|flour|atta|oil|honey|spice|masala|oats|poha/i.test(name)) {
    return 'pasta'
  }
  return artwork[category] ?? 'bag'
}

export async function createBatch(db, shop, input, now = Date.now()) {
  const productId = crypto.randomUUID()
  const batchId = crypto.randomUUID()
  const brand = input.brand
  const art = listingArt(input)
  await db.batch([
    db.prepare('INSERT INTO products VALUES(?,?,?,?,?)')
      .bind(productId, input.name, brand, input.category, art),
    db.prepare(`
      INSERT INTO batches(id,product_id,shop_id,price_paise,original_paise,stock,date_type,date_at,pickup_from,pickup_until,moderation_status,description,notes,show_contact,listing_kind,dietary_tags,happy_hour_enabled,happy_hour_extra_pct,happy_hour_lead_mins,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?,?,?,?,?,?)
    `).bind(
      batchId, productId, shop.id, input.pricePaise, input.originalPaise, input.stock,
      input.dateType, input.dateAt, input.pickupFrom ?? null, input.pickupUntil,
      input.description, input.notes, Number(input.showContact), input.listingKind,
      JSON.stringify(input.dietary ?? []), Number(Boolean(input.happyHourEnabled)), input.happyHourExtraPct ?? 15, input.happyHourLeadMins ?? 60, now,
    ),
    db.prepare('INSERT INTO batch_search VALUES(?,?,?,?,?,?)')
      .bind(batchId, input.name, brand, input.category, shop.name, shop.locality),
    db.prepare("UPDATE batches SET moderation_status='approved' WHERE id=? AND moderation_status='pending'")
      .bind(batchId),
    db.prepare('INSERT INTO audit_logs(shop_id,entity_id,event,detail,created_at) VALUES(?,?,?,?,?)')
      .bind(shop.id, batchId, 'system_review_approved', 'fast_safety_pass', now),
  ])
  return {
    id: batchId,
    moderationStatus: 'approved',
    name: input.name,
    brand,
    category: input.category,
    art,
    pricePaise: input.pricePaise,
    originalPaise: input.originalPaise,
    stock: input.stock,
    listingKind: input.listingKind,
    dietary: input.dietary ?? [],
    dateType: input.dateType,
    dateAt: input.dateAt,
    pickupUntil: input.pickupUntil,
    happyHourEnabled: Number(Boolean(input.happyHourEnabled)),
    happyHourExtraPct: input.happyHourExtraPct ?? 15,
    happyHourLeadMins: input.happyHourLeadMins ?? 60,
  }
}

export async function suspendBatch(db, batchId, shopId, now, soldOut = false) {
  const [result] = await db.batch([
    db.prepare('UPDATE batches SET suspended=1 WHERE id=? AND shop_id=? RETURNING id').bind(batchId, shopId),
    db.prepare(`
      UPDATE orders SET status=CASE WHEN expires_at<=? THEN 'expired' ELSE 'cancelled' END
      WHERE shop_id=? AND status='reserved' AND id IN (SELECT order_id FROM order_items WHERE batch_id=?)
    `).bind(now, shopId, batchId),
    ...(soldOut ? [db.prepare('UPDATE batches SET stock=0 WHERE id=? AND shop_id=?').bind(batchId, shopId)] : []),
  ])
  return result.results[0]
}

const istOffsetMs = 19_800_000
const dayMs = 86_400_000

export async function bulkCloseOutBatches(db, shopId, action, now = Date.now()) {
  if (action === 'clear_expired') {
    const [updated] = await db.batch([
      db.prepare(`
        UPDATE batches
        SET suspended=1
        WHERE shop_id=? AND suspended=0 AND (pickup_until<=? OR stock=0)
        RETURNING id
      `).bind(shopId, now),
      db.prepare(`
        UPDATE orders
        SET status=CASE WHEN expires_at<=? THEN 'expired' ELSE 'cancelled' END
        WHERE shop_id=? AND status='reserved' AND id IN (
          SELECT i.order_id FROM order_items i JOIN batches b ON b.id=i.batch_id
          WHERE b.shop_id=? AND (b.pickup_until<=? OR b.stock=0)
        )
      `).bind(now, shopId, shopId, now),
      db.prepare(`
        UPDATE batches
        SET stock=0
        WHERE shop_id=? AND suspended=1 AND (pickup_until<=? OR stock=0)
      `).bind(shopId, now),
    ])
    return { action, updatedCount: updated.results.length }
  }
  if (action === 'sold_out_all') {
    const [updated] = await db.batch([
      db.prepare(`
        UPDATE batches
        SET suspended=1
        WHERE shop_id=? AND suspended=0 AND moderation_status<>'rejected'
        RETURNING id
      `).bind(shopId),
      db.prepare(`
        UPDATE orders
        SET status=CASE WHEN expires_at<=? THEN 'expired' ELSE 'cancelled' END
        WHERE shop_id=? AND status='reserved'
      `).bind(now, shopId),
      db.prepare(`
        UPDATE batches
        SET stock=0
        WHERE shop_id=? AND suspended=1 AND moderation_status<>'rejected'
      `).bind(shopId),
    ])
    return { action, updatedCount: updated.results.length }
  }
  if (action === 'extend_expiring') {
    const horizon = now + 12 * 3_600_000
    const updated = await db.prepare(`
      UPDATE batches
      SET pickup_until=pickup_until + ?, date_at=date_at + ?
      WHERE shop_id=? AND suspended=0 AND stock>0 AND moderation_status='approved'
        AND pickup_until>? AND pickup_until<=?
      RETURNING id
    `).bind(dayMs, dayMs, shopId, now, horizon).all()
    return { action, updatedCount: updated.results.length }
  }
  return null
}

function formatHourSlot(hour24) {
  const format = h => {
    const norm = ((h % 24) + 24) % 24
    return `${norm % 12 === 0 ? 12 : norm % 12} ${norm < 12 ? 'AM' : 'PM'}`
  }
  return `${format(hour24)} – ${format(hour24 + 1)} IST`
}

export async function shopAnalytics(db, shopId, now = Date.now()) {
  const since = now - 7 * dayMs
  const [listedRow, orderStats, peakRow] = await Promise.all([
    db.prepare(`
      SELECT count(*) AS count
      FROM batches b
      WHERE b.shop_id=? AND b.moderation_status<>'rejected'
        AND (
          CASE WHEN b.created_at > 0 THEN b.created_at
            ELSE COALESCE((SELECT a.created_at FROM audit_logs a WHERE a.entity_id=b.id AND a.event='batch_created' LIMIT 1), 0)
          END
        ) >= ?
    `).bind(shopId, since).first(),
    db.prepare(`
      SELECT
        count(CASE WHEN o.status='collected' THEN 1 END) AS pickupsCompleted,
        count(CASE WHEN o.status IN ('cancelled','expired') OR (o.status='reserved' AND o.expires_at<=?) THEN 1 END) AS cancelledOrExpired,
        COALESCE((
          SELECT sum(i.quantity) FROM order_items i JOIN orders o2 ON o2.id=i.order_id
          WHERE o2.shop_id=? AND o2.status='collected' AND o2.created_at>=?
        ), 0) AS unitsRescued
      FROM orders o
      WHERE o.shop_id=? AND o.created_at>=?
    `).bind(now, shopId, since, shopId, since).first(),
    db.prepare(`
      SELECT (((created_at + ?) % ?) / 3600000) AS hour, count(*) AS count
      FROM orders
      WHERE shop_id=? AND status='collected' AND created_at>=?
      GROUP BY hour
      ORDER BY count DESC, hour ASC
      LIMIT 1
    `).bind(istOffsetMs, dayMs, shopId, since).first(),
  ])
  return {
    windowDays: 7,
    since,
    until: now,
    itemsListed: listedRow?.count ?? 0,
    pickupsCompleted: orderStats?.pickupsCompleted ?? 0,
    cancelledOrExpired: orderStats?.cancelledOrExpired ?? 0,
    unitsRescued: orderStats?.unitsRescued ?? 0,
    peakRescueHour: peakRow ? {
      hour: peakRow.hour,
      count: peakRow.count,
      label: formatHourSlot(peakRow.hour),
    } : null,
  }
}

export async function updateBatch(db, shopId, batchId, patch, now = Date.now()) {
  const existing = await db.prepare(`
    SELECT b.id, b.stock, b.price_paise AS pricePaise, b.original_paise AS originalPaise,
      b.pickup_from AS pickupFrom, b.pickup_until AS pickupUntil, b.date_at AS dateAt,
      b.happy_hour_enabled AS happyHourEnabled, b.happy_hour_extra_pct AS happyHourExtraPct,
      b.happy_hour_lead_mins AS happyHourLeadMins,
      b.suspended, b.moderation_status AS moderationStatus, s.verified
    FROM batches b JOIN shops s ON s.id=b.shop_id
    WHERE b.id=? AND b.shop_id=?
  `).bind(batchId, shopId).first()
  if (!existing || existing.suspended || existing.moderationStatus === 'rejected' || !existing.verified || (patch.pickupUntil === undefined && existing.pickupUntil <= now)) {
    return { status: 409, body: { error: 'batch_unavailable' } }
  }
  const stock = patch.stock !== undefined
    ? patch.stock
    : patch.delta !== undefined
      ? existing.stock + patch.delta
      : existing.stock
  const pricePaise = patch.pricePaise ?? existing.pricePaise
  const pickupUntil = patch.pickupUntil ?? existing.pickupUntil
  const dateAt = patch.dateAt ?? Math.max(existing.dateAt, pickupUntil)
  const happyHourEnabled = patch.happyHourEnabled !== undefined ? Number(Boolean(patch.happyHourEnabled)) : existing.happyHourEnabled
  const happyHourExtraPct = patch.happyHourExtraPct ?? existing.happyHourExtraPct
  const happyHourLeadMins = patch.happyHourLeadMins ?? existing.happyHourLeadMins ?? 60
  if (stock < 0 || stock > 9999) return { status: 409, body: { error: 'batch_unavailable' } }
  if (pricePaise > existing.originalPaise || 100 * (existing.originalPaise - pricePaise) < 15 * existing.originalPaise) {
    return { status: 422, body: { error: 'discount_too_low' } }
  }
  if (pickupUntil <= now || (existing.pickupFrom != null && existing.pickupFrom >= pickupUntil) || dateAt < pickupUntil || dateAt > now + maxFutureMs) {
    return { status: 400, body: { error: 'invalid_batch' } }
  }
  const row = await db.prepare(`
    UPDATE batches SET stock=?, price_paise=?, pickup_until=?, date_at=?, happy_hour_enabled=?, happy_hour_extra_pct=?, happy_hour_lead_mins=?
    WHERE id=? AND shop_id=? AND suspended=0 AND moderation_status<>'rejected'
    RETURNING id, stock, price_paise AS pricePaise, pickup_until AS pickupUntil, date_at AS dateAt, happy_hour_enabled AS happyHourEnabled, happy_hour_extra_pct AS happyHourExtraPct, happy_hour_lead_mins AS happyHourLeadMins
  `).bind(stock, pricePaise, pickupUntil, dateAt, happyHourEnabled, happyHourExtraPct, happyHourLeadMins, batchId, shopId).first()
  return row ? { status: 200, body: row } : { status: 409, body: { error: 'batch_unavailable' } }
}

export async function merchantPickups(db, shopId, secret, now = Date.now()) {
  await expireOrders(db, now)
  const { results: orders } = await db.prepare(`
    SELECT id, created_at AS createdAt, expires_at AS expiresAt
    FROM orders
    WHERE shop_id=? AND status='reserved' AND expires_at>?
    ORDER BY expires_at ASC, id ASC
    LIMIT 30
  `).bind(shopId, now).all()
  if (!orders.length) return { items: [] }
  const items = await Promise.all(orders.map(async order => {
    const { results: lines } = await db.prepare(`
      SELECT i.batch_id AS batchId, p.name, i.quantity, i.price_paise AS pricePaise, b.listing_kind AS listingKind
      FROM order_items i JOIN batches b ON b.id=i.batch_id JOIN products p ON p.id=b.product_id
      WHERE i.order_id=? ORDER BY i.batch_id
    `).bind(order.id).all()
    const totalPaise = lines.reduce((sum, line) => sum + line.pricePaise * line.quantity, 0)
    const hint = secret ? `••••${(await pickupShortCode(secret, order.id)).slice(-2)}` : null
    return {
      id: order.id,
      createdAt: order.createdAt,
      expiresAt: order.expiresAt,
      totalPaise,
      pickupHint: hint,
      items: lines,
    }
  }))
  return { items }
}
