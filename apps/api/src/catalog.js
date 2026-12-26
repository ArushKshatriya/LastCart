import { formatShopAddress, parseShopTimings } from '@lastcart/shared'
import { picturePath } from './images.js'
const centers = {
  'Thane West': [19.214, 72.977],
  Mumbai: [19.076, 72.878],
  'Navi Mumbai': [19.033, 73.029],
}
const hubCities = {
  'Thane West': 'thane',
  Mumbai: 'mumbai',
  'Navi Mumbai': 'navi mumbai',
}
export const localities = Object.keys(centers)

function parseJsonArray(raw) {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function formatShopRating(up, total) {
  if (!total || total <= 0) return null
  return { up: Number(up ?? 0), total: Number(total), scorePercent: Math.round(100 * Number(up ?? 0) / Number(total)) }
}

export async function listDeals(db, filters, now = Date.now()) {
  const hasKnownCenter = Boolean(filters.center || centers[filters.locality])
  const [latitude, longitude] = filters.center ?? centers[filters.locality] ?? centers[localities[0]]
  const effectiveRadius = !filters.ids && !filters.center && !filters.shopId && centers[filters.locality]
    ? Math.min(12, filters.radius > 25 ? 10 : filters.radius)
    : filters.radius
  const words = filters.q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  const clauses = ['s.verified = 1', 'b.suspended = 0', "b.moderation_status = 'approved'", 'b.stock > 0', 'b.pickup_until > ?']
  const values = hasKnownCenter ? [latitude, longitude, latitude, now] : [now]
  if (filters.ids) {
    clauses.push(`b.id IN (${filters.ids.map(() => '?').join(',')})`)
    values.push(...filters.ids)
  } else if (filters.center) {
    clauses.push('(s.latitude <> 0 OR s.longitude <> 0)')
    const latDelta = filters.radius / 110.0
    clauses.push('s.latitude BETWEEN ?3-? AND ?3+?')
    values.push(latDelta, latDelta)
    if (Math.abs(latitude) + latDelta < 89) {
      const lngDelta = filters.radius / (110.0 * Math.cos(latitude * Math.PI / 180))
      if (longitude - lngDelta >= -180 && longitude + lngDelta <= 180) {
        clauses.push('s.longitude BETWEEN ?2-? AND ?2+?')
        values.push(lngDelta, lngDelta)
      }
    }
  } else if (!filters.shopId) {
    if (centers[filters.locality]) {
      const latDelta = effectiveRadius / 110.0
      const lngDelta = effectiveRadius / (110.0 * Math.cos(latitude * Math.PI / 180))
      const hubCity = hubCities[filters.locality]
      clauses.push(`(
        s.locality = ?
        OR ((s.latitude <> 0 OR s.longitude <> 0) AND s.latitude BETWEEN ?3-? AND ?3+? AND s.longitude BETWEEN ?2-? AND ?2+?)
        ${hubCity ? "OR (s.latitude = 0 AND s.longitude = 0 AND lower(coalesce(json_extract(a.address_json,'$.city'),'')) = ?)" : ''}
      )`)
      values.push(filters.locality, latDelta, latDelta, lngDelta, lngDelta)
      if (hubCity) values.push(hubCity)
    } else {
      clauses.push('s.locality = ?')
      values.push(filters.locality)
    }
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
  if (filters.listingKind) {
    clauses.push('b.listing_kind=?')
    values.push(filters.listingKind)
  }
  if (filters.dietary?.length) {
    for (const tag of filters.dietary) {
      clauses.push('EXISTS (SELECT 1 FROM json_each(b.dietary_tags) WHERE value = ?)')
      values.push(tag)
    }
  }
  const sort = {
    nearby: 'distance',
    price: 'pricePaise',
    discount: '-discount',
    ending_soon: 'pickupUntil',
    newest: '-createdAt',
  }[filters.sort]
  const sql = `
    WITH available AS (
      SELECT b.id, b.shop_id AS shopId, p.name, p.brand, p.category, p.art, s.name AS shop, s.locality, s.longitude, s.latitude, b.image_key AS imageKey,
        b.price_paise AS pricePaise, b.original_paise AS originalPaise, b.stock, b.description, b.notes, a.address_json AS addressJson,
        CASE WHEN b.show_contact=1 THEN a.phone END AS shopPhone,
        b.listing_kind AS listingKind, b.dietary_tags AS dietaryTags, b.date_type AS dateType, b.date_at AS dateAt, b.pickup_from AS pickupFrom, b.pickup_until AS pickupUntil, b.created_at AS createdAt,
        b.happy_hour_enabled AS happyHourEnabled, b.happy_hour_extra_pct AS happyHourExtraPct,
        b.happy_hour_lead_mins AS happyHourLeadMins,
        b.happy_hour_original_paise AS happyHourOriginalPaise, b.happy_hour_triggered_at AS happyHourTriggeredAt,
        (SELECT count(*) FROM order_ratings r WHERE r.shop_id=s.id) AS ratingTotal,
        (SELECT coalesce(sum(CASE WHEN r.thumb='up' THEN 1 ELSE 0 END), 0) FROM order_ratings r WHERE r.shop_id=s.id) AS ratingUp,
        CASE WHEN b.original_paise > 0 THEN (100 * (b.original_paise-b.price_paise))/b.original_paise ELSE 0 END AS discount,
        ${hasKnownCenter ? `CASE WHEN s.latitude=0 AND s.longitude=0 THEN 0 ELSE round(12742 * asin(min(1,sqrt(pow(sin(radians(s.latitude-?)/2),2)
          + cos(radians(s.latitude))*cos(radians(?3))*pow(sin(radians(s.longitude-?2)/2),2)))),3) END` : '0'} AS distance
      FROM shops s JOIN batches b ON b.shop_id=s.id JOIN products p ON p.id=b.product_id
      LEFT JOIN merchant_applications a ON a.id=(SELECT id FROM merchant_applications WHERE shop_id=s.id ORDER BY created_at, id LIMIT 1)
      WHERE ${clauses.join(' AND ')}
    )
    SELECT *, ${sort} AS sortKey FROM available
    WHERE ${hasKnownCenter ? 'distance<=? AND ' : ''}discount>=?
    ${filters.cursor ? `AND (${sort}, id) > (?, ?)` : ''}
    ORDER BY sortKey,id LIMIT ?`
  if (hasKnownCenter) values.push(effectiveRadius)
  values.push(filters.minDiscount)
  if (filters.cursor) values.push(filters.cursor[0], filters.cursor[1])
  values.push(filters.limit + 1)
  const { results } = await db.prepare(sql).bind(...values).all()
  const page = results.slice(0, filters.limit)
  const last = page.at(-1)
  return {
    items: page.map(({ sortKey, imageKey, addressJson, dietaryTags, ratingTotal, ratingUp, ...item }) => {
      const timings = parseShopTimings(addressJson)
      return {
        ...item,
        dietary: parseJsonArray(dietaryTags),
        shopRating: formatShopRating(ratingUp, ratingTotal),
        imagePath: picturePath(imageKey),
        shopAddress: formatShopAddress(addressJson),
        shopOpenTime: timings.openTime,
        shopCloseTime: timings.closeTime,
      }
    }),
    nextCursor: results.length > filters.limit ? JSON.stringify([last.sortKey, last.id]) : null,
  }
}

export async function getShopSummary(db, shopId, now = Date.now()) {
  const row = await db.prepare(`
    SELECT s.id, s.name, s.locality, s.latitude, s.longitude,
      (SELECT a.address_json FROM merchant_applications a WHERE a.shop_id=s.id ORDER BY a.created_at, a.id LIMIT 1) AS addressJson,
      (SELECT count(*) FROM batches b WHERE b.shop_id=s.id AND b.stock>0 AND b.suspended=0 AND b.moderation_status='approved' AND b.pickup_until>? AND b.price_paise<b.original_paise) AS dealCount
    FROM shops s
    WHERE s.id=? AND s.verified=1
  `).bind(now, shopId).first()
  if (!row) return null
  const { results: ratings } = await db.prepare(
    'SELECT thumb, tags_json AS tagsJson FROM order_ratings WHERE shop_id=? ORDER BY created_at DESC LIMIT 200'
  ).bind(shopId).all()
  let up = 0
  /** @type {Record<string, number>} */
  const tagCounts = {}
  for (const r of ratings) {
    if (r.thumb === 'up') up++
    for (const tag of parseJsonArray(r.tagsJson)) {
      tagCounts[tag] = (tagCounts[tag] ?? 0) + 1
    }
  }
  const baseRating = formatShopRating(up, ratings.length)
  const timings = parseShopTimings(row.addressJson)
  return {
    id: row.id,
    name: row.name,
    locality: row.locality,
    latitude: row.latitude,
    longitude: row.longitude,
    address: formatShopAddress(row.addressJson),
    openTime: timings.openTime,
    closeTime: timings.closeTime,
    dealCount: row.dealCount ?? 0,
    shopRating: baseRating ? { ...baseRating, tags: tagCounts } : null,
  }
}

export async function listNearbyShops(db, { latitude, longitude, radius }, now = Date.now()) {
  const latDelta = radius / 110.0
  const hasLngBound = Math.abs(latitude) + latDelta < 89
  const lngDelta = hasLngBound ? radius / (110.0 * Math.cos(latitude * Math.PI / 180)) : 360
  const useLngBound = hasLngBound && longitude - lngDelta >= -180 && longitude + lngDelta <= 180
  const { results } = await db.prepare(`
    WITH nearby AS (
      SELECT s.id, s.name, s.locality, s.latitude, s.longitude,
        12742 * asin(min(1, sqrt(pow(sin(radians(s.latitude-?1)/2),2)
          + cos(radians(s.latitude))*cos(radians(?1))*pow(sin(radians(s.longitude-?2)/2),2)))) AS distance
      FROM shops s
      WHERE s.verified = 1 AND (s.latitude <> 0 OR s.longitude <> 0) AND s.latitude BETWEEN ?1-?5 AND ?1+?5
        ${useLngBound ? 'AND s.longitude BETWEEN ?2-?6 AND ?2+?6' : ''}
        AND COALESCE((SELECT json_extract(a.address_json, '$.showOnRadar') FROM merchant_applications a WHERE a.shop_id=s.id ORDER BY a.created_at, a.id LIMIT 1), 1) = 1
    ), discounted AS (
      SELECT *, (SELECT a.address_json FROM merchant_applications a WHERE a.shop_id=nearby.id ORDER BY a.created_at, a.id LIMIT 1) AS addressJson,
        (SELECT count(*) FROM batches b WHERE b.shop_id=nearby.id
        AND b.stock>0 AND b.suspended=0 AND b.moderation_status='approved' AND b.pickup_until>?4
        AND b.price_paise<b.original_paise) AS dealCount,
        (SELECT count(*) FROM order_ratings r WHERE r.shop_id=nearby.id) AS ratingTotal,
        (SELECT coalesce(sum(CASE WHEN r.thumb='up' THEN 1 ELSE 0 END), 0) FROM order_ratings r WHERE r.shop_id=nearby.id) AS ratingUp
      FROM nearby WHERE distance<=?3
    )
    SELECT * FROM discounted WHERE dealCount>0 ORDER BY distance,id
  `).bind(latitude, longitude, radius, now, latDelta, ...(useLngBound ? [lngDelta] : [])).all()
  return {
    items: results.map(({ ratingTotal, ratingUp, addressJson, ...shop }) => {
      const timings = parseShopTimings(addressJson)
      return {
        ...shop,
        openTime: timings.openTime,
        closeTime: timings.closeTime,
        shopRating: formatShopRating(ratingUp, ratingTotal),
      }
    }),
  }
}
