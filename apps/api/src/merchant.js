import { allDietaryIds, hasDietaryConflict } from '@lastcart/shared'
import { z } from 'zod'

const maxFutureMs = 5 * 366 * 86_400_000
const dietaryEnum = z.enum(allDietaryIds)

export const listingSchema = z.object({
  name: z.string().trim().min(2).max(90),
  brand: z.string().trim().min(1).max(60),
  description: z.string().trim().max(420).default(''),
  notes: z.string().trim().max(220).default(''),
  showContact: z.boolean().default(false),
  listingKind: z.enum(['item', 'surprise_bag']).default('item'),
  dietary: z.array(dietaryEnum).max(allDietaryIds.length).default([]).transform(list => [...new Set(list)]),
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
  && !hasDietaryConflict(item.dietary)
  && item.dateAt <= Date.now() + maxFutureMs
  && item.pickupUntil <= Date.now() + maxFutureMs)

const artwork = { Bakery: 'bread', Produce: 'leaf', Dairy: 'milk', Pantry: 'pasta', Other: 'bread' }

function listingArt({ name, category, listingKind }) {
  if (listingKind === 'surprise_bag') return 'bag'
  if (category === 'Bakery' && /croissant/i.test(name)) return 'croissant'
  if (category === 'Produce' && /fruit|berr|apple|mango|grape|banana/i.test(name)) return 'fruit'
  return artwork[category]
}

export async function createBatch(db, shop, input) {
  const productId = crypto.randomUUID()
  const batchId = crypto.randomUUID()
  const brand = input.brand
  await db.batch([
    db.prepare('INSERT INTO products VALUES(?,?,?,?,?)')
      .bind(productId, input.name, brand, input.category, listingArt(input)),
    db.prepare(`
      INSERT INTO batches(id,product_id,shop_id,price_paise,original_paise,stock,date_type,date_at,pickup_from,pickup_until,moderation_status,description,notes,show_contact,listing_kind,dietary_tags)
      VALUES(?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?,?)
    `).bind(
      batchId, productId, shop.id, input.pricePaise, input.originalPaise, input.stock,
      input.dateType, input.dateAt, input.pickupFrom ?? null, input.pickupUntil,
      input.description, input.notes, Number(input.showContact), input.listingKind,
      JSON.stringify(input.dietary ?? []),
    ),
    db.prepare('INSERT INTO batch_search VALUES(?,?,?,?,?,?)')
      .bind(batchId, input.name, brand, input.category, shop.name, shop.locality),
  ])
  return { id: batchId, moderationStatus: 'pending' }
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
