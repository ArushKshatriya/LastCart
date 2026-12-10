import { picturePath } from './images.js'
const centers = {
  'Thane West': [19.214, 72.977],
  Mumbai: [19.076, 72.878],
  'Navi Mumbai': [19.033, 73.029],
}
export const localities = Object.keys(centers)

function formatShopAddress(raw) {
  if (!raw) return null
  const { shopNumber, street, area, city, state, pin } = JSON.parse(raw)
  return [shopNumber, street, area, city, state, pin].filter(Boolean).join(', ')
}

export async function listDeals(db, filters, now = Date.now()) {
  const [latitude, longitude] = filters.center ?? centers[filters.locality] ?? centers[localities[0]]
  const words = filters.q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  const clauses = ['s.verified = 1', 'b.suspended = 0', "b.moderation_status = 'approved'", 'b.stock > 0', 'b.pickup_until > ?']
  const values = [latitude, longitude, latitude, now]
  if (filters.ids) {
    clauses.push(`b.id IN (${filters.ids.map(() => '?').join(',')})`)
    values.push(...filters.ids)
  } else if (!filters.center) {
    clauses.push('s.locality = ?')
    values.push(filters.locality)
  } else {
    clauses.push('s.latitude BETWEEN ?3-?/110.0 AND ?3+?/110.0')
    values.push(filters.radius, filters.radius)
  }
  if (words.length) {
    clauses.push('b.id IN (SELECT batch_id FROM batch_search WHERE batch_search MATCH ?)')
    values.push(words.map(word => `"${word}"*`).join(' AND '))
  }
  if (filters.discounted) clauses.push('b.price_paise < b.original_paise')
  if (filters.shopId) {
    clauses.push('s.id = ?')
    values.push(filters.shopId)
  }
  if (filters.category) {
    clauses.push('p.category=?')
    values.push(filters.category)
  }
  const sort = { nearby: 'distance', price: 'pricePaise', discount: '-discount' }[filters.sort]
  const sql = `
    WITH available AS (
      SELECT b.id, b.shop_id AS shopId, p.name, p.brand, p.category, p.art, s.name AS shop, s.locality, s.longitude, s.latitude, b.image_key AS imageKey,
        b.price_paise AS pricePaise, b.original_paise AS originalPaise, b.stock, b.description, b.notes, a.address_json AS addressJson,
        CASE WHEN b.show_contact=1 THEN a.phone END AS shopPhone,
        b.date_type AS dateType, b.date_at AS dateAt, b.pickup_until AS pickupUntil,
        (100 * (b.original_paise-b.price_paise) + b.original_paise - 1)/b.original_paise AS discount,
        round(12742 * asin(min(1,sqrt(pow(sin(radians(s.latitude-?)/2),2)
          + cos(radians(s.latitude))*cos(radians(?3))*pow(sin(radians(s.longitude-?2)/2),2)))),3) AS distance
      FROM shops s JOIN batches b ON b.shop_id=s.id JOIN products p ON p.id=b.product_id
      LEFT JOIN merchant_applications a ON a.id=(SELECT id FROM merchant_applications WHERE shop_id=s.id LIMIT 1)
      WHERE ${clauses.join(' AND ')}
    )
    SELECT *, ${sort} AS sortKey FROM available
    WHERE distance<=? AND discount>=?
    ${filters.cursor ? `AND (${sort}, id) > (?, ?)` : ''}
    ORDER BY sortKey,id LIMIT ?`
  values.push(filters.radius, filters.minDiscount)
  if (filters.cursor) values.push(filters.cursor[0], filters.cursor[1])
  values.push(filters.limit + 1)
  const { results } = await db.prepare(sql).bind(...values).all()
  const page = results.slice(0, filters.limit)
  const last = page.at(-1)
  return {
    items: page.map(({ sortKey, imageKey, addressJson, ...item }) => ({
      ...item, imagePath: picturePath(imageKey), shopAddress: formatShopAddress(addressJson),
    })),
    nextCursor: results.length > filters.limit ? JSON.stringify([last.sortKey, last.id]) : null,
  }
}

export async function listNearbyShops(db, { latitude, longitude, radius }, now = Date.now()) {
  const { results } = await db.prepare(`
    WITH nearby AS (
      SELECT s.id, s.name, s.locality, s.latitude, s.longitude,
        12742 * asin(min(1, sqrt(pow(sin(radians(s.latitude-?1)/2),2)
          + cos(radians(s.latitude))*cos(radians(?1))*pow(sin(radians(s.longitude-?2)/2),2)))) AS distance
      FROM shops s
      WHERE s.verified = 1 AND s.latitude BETWEEN ?1-?3/110.0 AND ?1+?3/110.0
    ), discounted AS (
      SELECT *, (SELECT count(*) FROM batches b WHERE b.shop_id=nearby.id
        AND b.stock>0 AND b.suspended=0 AND b.moderation_status='approved' AND b.pickup_until>?4
        AND b.price_paise<b.original_paise) AS dealCount
      FROM nearby WHERE distance<=?3
    )
    SELECT * FROM discounted WHERE dealCount>0 ORDER BY distance,id
  `).bind(latitude, longitude, radius, now).all()
  return { items: results }
}
