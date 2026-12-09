import { z } from 'zod'

export const listingSchema = z.object({
  name: z.string().trim().min(2).max(90),
  brand: z.string().trim().min(1).max(60),
  category: z.enum(['Bakery', 'Produce', 'Dairy', 'Pantry']),
  pricePaise: z.number().int().min(1).max(1_000_000),
  originalPaise: z.number().int().min(1).max(1_000_000),
  stock: z.number().int().min(1).max(9999),
  dateType: z.enum(['Best before', 'Use by']),
  dateAt: z.number().int().positive(),
  pickupUntil: z.number().int().positive(),
}).refine(item => item.originalPaise >= item.pricePaise && item.dateAt >= item.pickupUntil)

const artwork = { Bakery: 'bread', Produce: 'leaf', Dairy: 'milk', Pantry: 'pasta' }

export async function createBatch(db, shop, input) {
  const productId = crypto.randomUUID()
  const batchId = crypto.randomUUID()
  await db.batch([
    db.prepare('INSERT INTO products VALUES(?,?,?,?,?)')
      .bind(productId, input.name, input.brand, input.category, artwork[input.category]),
    db.prepare(`
      INSERT INTO batches(id,product_id,shop_id,price_paise,original_paise,stock,date_type,date_at,pickup_until,moderation_status)
      VALUES(?,?,?,?,?,?,?,?,?,'pending')
    `).bind(batchId, productId, shop.id, input.pricePaise, input.originalPaise, input.stock, input.dateType, input.dateAt, input.pickupUntil),
    db.prepare('INSERT INTO batch_search VALUES(?,?,?,?,?,?)')
      .bind(batchId, input.name, input.brand, input.category, shop.name, shop.locality),
  ])
  return { id: batchId, moderationStatus: 'pending' }
}

export async function suspendBatch(db, batchId, shopId, now) {
  const [result] = await db.batch([
    db.prepare('UPDATE batches SET suspended=1 WHERE id=? AND shop_id=? RETURNING id').bind(batchId, shopId),
    db.prepare(`
      UPDATE orders SET status=CASE WHEN expires_at<=? THEN 'expired' ELSE 'cancelled' END
      WHERE shop_id=? AND status='reserved' AND id IN (SELECT order_id FROM order_items WHERE batch_id=?)
    `).bind(now, shopId, batchId),
  ])
  return result.results[0]
}
