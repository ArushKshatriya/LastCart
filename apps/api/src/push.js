import { parseShopTimings } from '@lastcart/shared'
import { pickupShortCode } from './crypto.js'

const istOffsetMs = 19_800_000
const dayMs = 86_400_000
const happyHourWindowMins = 60

const copy = {
  reserved: 'Your pickup has been reserved.',
  collected: 'Your pickup was marked collected.',
  cancelled: 'Your pickup has been cancelled.',
  expired: 'Your pickup reservation has expired.',
}
const expiryLeadMs = 10 * 60_000
export const pushToken = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,160}\]$/
const maxAttempts = 5

function haversineKm(lat1, lng1, lat2, lng2) {
  const rad = deg => deg * Math.PI / 180
  const dLat = rad(lat2 - lat1)
  const dLng = rad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)))
}

async function dispatchDevices(env, { deliveryTable, fkColumn, recordId, userId, title, body, data, devices }) {
  let retryable = false
  try {
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(env.EXPO_PUSH_ACCESS_TOKEN && { Authorization: `Bearer ${env.EXPO_PUSH_ACCESS_TOKEN}` }),
      },
      body: JSON.stringify(devices.map(({ token }) => ({ to: token, title, body, data, ttl: 3600 }))),
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) {
      retryable = response.status >= 500 || response.status === 429
      await env.DB.batch(devices.map(({ token }) => env.DB.prepare(
        `UPDATE ${deliveryTable} SET attempts=attempts+1, state=CASE WHEN ? OR attempts+1>=? THEN 'failed' ELSE 'pending' END WHERE ${fkColumn}=? AND token=?`
      ).bind(retryable ? 0 : 1, maxAttempts, recordId, token)))
      return retryable
    }
    const payload = await response.json()
    const tickets = payload?.data
    if (!Array.isArray(tickets) || tickets.length !== devices.length) {
      await env.DB.batch(devices.map(({ token }) => env.DB.prepare(
        `UPDATE ${deliveryTable} SET attempts=attempts+1, state=CASE WHEN attempts+1>=? THEN 'failed' ELSE 'pending' END WHERE ${fkColumn}=? AND token=?`
      ).bind(maxAttempts, recordId, token)))
      return true
    }
    const updates = []
    for (let index = 0; index < devices.length; index++) {
      const { token } = devices[index]
      const ticketError = tickets[index]?.details?.error
      if (ticketError === 'DeviceNotRegistered') {
        updates.push(env.DB.prepare('DELETE FROM push_devices WHERE token=? AND user_id=?').bind(token, userId))
        updates.push(env.DB.prepare(`UPDATE ${deliveryTable} SET state='failed',attempts=attempts+1 WHERE ${fkColumn}=? AND token=?`).bind(recordId, token))
      } else if (ticketError === 'MessageRateExceeded') {
        retryable = true
        updates.push(env.DB.prepare(`UPDATE ${deliveryTable} SET attempts=attempts+1, state=CASE WHEN attempts+1>=? THEN 'failed' ELSE 'pending' END WHERE ${fkColumn}=? AND token=?`).bind(maxAttempts, recordId, token))
      } else if (tickets[index]?.status === 'error') {
        updates.push(env.DB.prepare(`UPDATE ${deliveryTable} SET state='failed',attempts=attempts+1 WHERE ${fkColumn}=? AND token=?`).bind(recordId, token))
      } else {
        updates.push(env.DB.prepare(`UPDATE ${deliveryTable} SET state='submitted',attempts=attempts+1 WHERE ${fkColumn}=? AND token=?`).bind(recordId, token))
      }
    }
    if (updates.length) await env.DB.batch(updates)
    return retryable
  } catch {
    await env.DB.batch(devices.map(({ token }) => env.DB.prepare(
      `UPDATE ${deliveryTable} SET attempts=attempts+1, state=CASE WHEN attempts+1>=? THEN 'failed' ELSE 'pending' END WHERE ${fkColumn}=? AND token=?`
    ).bind(maxAttempts, recordId, token)))
    return true
  }
}

export async function enqueueExpiryReminders(db, now = Date.now()) {
  const { results } = await db.prepare(`
    INSERT INTO notifications(user_id, order_id, event, created_at)
    SELECT o.user_id, o.id, 'expiring_soon', ?
    FROM orders o
    WHERE o.status='reserved'
      AND o.expires_at > ?
      AND o.expires_at <= ?
      AND COALESCE((SELECT pickup_updates FROM notification_preferences WHERE user_id=o.user_id), 1)=1
      AND EXISTS (SELECT 1 FROM push_devices d WHERE d.user_id=o.user_id AND d.updated_at<=?)
    ON CONFLICT(order_id, event) DO NOTHING
    RETURNING id
  `).bind(now, now, now + expiryLeadMs, now).all()
  return results.length
}

export async function sendPendingPush(env, now = Date.now()) {
  if (env.ENABLE_PUSH !== '1') return
  const lease = now + 120_000
  const { results: events } = await env.DB.prepare(`
    UPDATE notifications SET push_lease_until=?, push_attempts=push_attempts+1
    WHERE id IN (SELECT id FROM notifications WHERE push_state='pending' AND push_lease_until<=?
      ORDER BY id LIMIT 30)
    RETURNING id,user_id,order_id,event,created_at,push_attempts AS pushAttempts
  `).bind(lease, now).all()
  for (const event of events) {
    let title = 'LastCart'
    let body = copy[event.event] ?? 'Your pickup status has updated.'
    let data = {
      orderId: event.order_id,
      event: event.event,
      type: event.event,
      url: `lastcart://(market)/profile?order=${encodeURIComponent(event.order_id)}`,
    }
    if (event.event === 'expiring_soon') {
      const info = await env.DB.prepare(`
        SELECT o.status, o.expires_at AS expiresAt,
          (SELECT p.name FROM order_items i JOIN batches b ON b.id=i.batch_id JOIN products p ON p.id=b.product_id
            WHERE i.order_id=o.id ORDER BY i.batch_id LIMIT 1) AS firstItemName,
          (SELECT count(*) FROM order_items i WHERE i.order_id=o.id) AS itemCount
        FROM orders o WHERE o.id=?
      `).bind(event.order_id).first()
      if (!info || info.status !== 'reserved' || info.expiresAt <= now) {
        await env.DB.prepare("UPDATE notifications SET push_state='skipped' WHERE id=? AND push_lease_until=?")
          .bind(event.id, lease).run()
        continue
      }
      const minsLeft = Math.max(1, Math.min(10, Math.ceil((info.expiresAt - now) / 60_000)))
      const shortCode = env.PICKUP_SECRET ? await pickupShortCode(env.PICKUP_SECRET, event.order_id) : ''
      const itemLabel = info.itemCount > 1
        ? `${info.firstItemName || 'LastCart'} (+${info.itemCount - 1} more)`
        : (info.firstItemName || 'LastCart')
      title = 'LastCart pickup reminder'
      body = `Your ${itemLabel} pickup expires in ${minsLeft} min${shortCode ? ` — show code ${shortCode}` : ''}`
    }
    const { results: registered } = await env.DB.prepare(`
      SELECT token FROM push_devices WHERE user_id=? AND updated_at<=?
      AND COALESCE((SELECT pickup_updates FROM notification_preferences WHERE user_id=?),1)=1
      ORDER BY updated_at DESC LIMIT 10
    `).bind(event.user_id, event.created_at, event.user_id).all()
    if (registered.length) {
      await env.DB.batch(registered.map(({ token }) => env.DB.prepare(
        "INSERT INTO push_deliveries(notification_id,token,state,attempts) VALUES(?,?,'pending',0) ON CONFLICT(notification_id,token) DO NOTHING"
      ).bind(event.id, token)))
    }
    const { results: devices } = await env.DB.prepare(`
      SELECT d.token FROM push_deliveries d
      WHERE d.notification_id=? AND d.state='pending' AND d.attempts<?
        AND d.token IN (SELECT token FROM push_devices WHERE user_id=?)
        AND COALESCE((SELECT pickup_updates FROM notification_preferences WHERE user_id=?),1)=1
    `).bind(event.id, maxAttempts, event.user_id, event.user_id).all()
    const retryable = devices.length ? await dispatchDevices(env, {
      deliveryTable: 'push_deliveries', fkColumn: 'notification_id', recordId: event.id,
      userId: event.user_id, title, body, data, devices,
    }) : false
    const remaining = await env.DB.prepare(
      "SELECT count(*) AS count FROM push_deliveries WHERE notification_id=? AND state='pending'"
    ).bind(event.id).first()
    if (retryable && (remaining?.count ?? 0) > 0 && event.pushAttempts < maxAttempts) continue
    const sent = await env.DB.prepare(
      "SELECT count(*) AS submitted FROM push_deliveries WHERE notification_id=? AND state='submitted'"
    ).bind(event.id).first()
    const finalState = (remaining?.count ?? 0) === 0 && (sent?.submitted ?? 0) === 0 && registered.length > 0 ? 'failed' : 'submitted'
    await env.DB.prepare('UPDATE notifications SET push_state=? WHERE id=? AND push_lease_until=?')
      .bind(finalState, event.id, lease).run()
  }
}

export async function sendPendingDropAlerts(env, now = Date.now()) {
  if (env.ENABLE_PUSH !== '1') return
  const lease = now + 120_000
  const { results: alerts } = await env.DB.prepare(`
    UPDATE shop_drop_alerts SET push_lease_until=?, push_attempts=push_attempts+1
    WHERE id IN (
      SELECT id FROM shop_drop_alerts WHERE push_state='pending' AND push_lease_until<=? ORDER BY id LIMIT 30
    )
    RETURNING id,user_id,shop_id,batch_id,created_at,push_attempts AS pushAttempts
  `).bind(lease, now).all()
  for (const alert of alerts) {
    const info = await env.DB.prepare(`
      SELECT p.name, b.price_paise AS pricePaise, b.original_paise AS originalPaise,
        b.listing_kind AS listingKind, b.suspended, b.moderation_status AS moderationStatus, b.pickup_until AS pickupUntil,
        s.name AS shopName, s.latitude AS shopLat, s.longitude AS shopLng, s.verified AS shopVerified,
        f.latitude AS followLat, f.longitude AS followLng, f.radius_km AS radiusKm
      FROM batches b
      JOIN products p ON p.id=b.product_id
      JOIN shops s ON s.id=b.shop_id
      LEFT JOIN shop_follows f ON f.user_id=? AND f.shop_id=b.shop_id
      WHERE b.id=?
    `).bind(alert.user_id, alert.batch_id).first()
    if (!info || !info.shopVerified || info.suspended || info.moderationStatus !== 'approved' || info.pickupUntil <= now) {
      await env.DB.prepare("UPDATE shop_drop_alerts SET push_state='skipped' WHERE id=? AND push_lease_until=?").bind(alert.id, lease).run()
      continue
    }
    if (info.followLat != null && info.followLng != null && info.radiusKm != null) {
      if (haversineKm(info.followLat, info.followLng, info.shopLat, info.shopLng) > info.radiusKm) {
        await env.DB.prepare("UPDATE shop_drop_alerts SET push_state='skipped' WHERE id=? AND push_lease_until=?").bind(alert.id, lease).run()
        continue
      }
    }
    const { results: registered } = await env.DB.prepare(`
      SELECT token FROM push_devices WHERE user_id=?
      AND COALESCE((SELECT drop_alerts FROM notification_preferences WHERE user_id=?),1)=1
      ORDER BY updated_at DESC LIMIT 10
    `).bind(alert.user_id, alert.user_id).all()
    if (registered.length) {
      await env.DB.batch(registered.map(({ token }) => env.DB.prepare(
        "INSERT INTO shop_drop_deliveries(alert_id,token,state,attempts) VALUES(?,?,'pending',0) ON CONFLICT(alert_id,token) DO NOTHING"
      ).bind(alert.id, token)))
    }
    const { results: devices } = await env.DB.prepare(`
      SELECT d.token FROM shop_drop_deliveries d
      WHERE d.alert_id=? AND d.state='pending' AND d.attempts<?
        AND d.token IN (SELECT token FROM push_devices WHERE user_id=?)
        AND COALESCE((SELECT drop_alerts FROM notification_preferences WHERE user_id=?),1)=1
    `).bind(alert.id, maxAttempts, alert.user_id, alert.user_id).all()
    const discount = info.originalPaise > 0 ? Math.floor(100 * (info.originalPaise - info.pricePaise) / info.originalPaise) : 0
    const rupees = `₹${(info.pricePaise / 100).toFixed(info.pricePaise % 100 ? 2 : 0)}`
    const body = `${info.listingKind === 'surprise_bag' ? 'Surprise bag' : 'Fresh drop'}: ${info.name} · ${rupees}${discount > 0 ? ` (${discount}% off)` : ''}`
    const retryable = devices.length ? await dispatchDevices(env, {
      deliveryTable: 'shop_drop_deliveries', fkColumn: 'alert_id', recordId: alert.id,
      userId: alert.user_id, title: `${info.shopName} just dropped on LastCart`, body,
      data: {
        batchId: alert.batch_id,
        shopId: alert.shop_id,
        kind: 'shop_drop',
        url: `lastcart://deal/${encodeURIComponent(alert.batch_id)}`,
      }, devices,
    }) : false
    const remaining = await env.DB.prepare(
      "SELECT count(*) AS count FROM shop_drop_deliveries WHERE alert_id=? AND state='pending'"
    ).bind(alert.id).first()
    if (retryable && (remaining?.count ?? 0) > 0 && alert.pushAttempts < maxAttempts) continue
    const sent = await env.DB.prepare(
      "SELECT count(*) AS submitted FROM shop_drop_deliveries WHERE alert_id=? AND state='submitted'"
    ).bind(alert.id).first()
    const finalState = (remaining?.count ?? 0) === 0 && (sent?.submitted ?? 0) === 0 && registered.length > 0 ? 'failed' : 'submitted'
    await env.DB.prepare('UPDATE shop_drop_alerts SET push_state=? WHERE id=? AND push_lease_until=?')
      .bind(finalState, alert.id, lease).run()
  }
}

function parseHmMinutes(clock) {
  const m = String(clock ?? '').match(/^(\d{2}):(\d{2})$/)
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

function minutesUntilShopClose(addressJson, now) {
  const { openTime, closeTime } = parseShopTimings(addressJson)
  const openMin = parseHmMinutes(openTime)
  const closeMin = parseHmMinutes(closeTime)
  if (closeMin == null) return null
  const nowMin = Math.floor(((now + istOffsetMs) % dayMs) / 60_000)
  if (openMin == null || closeMin > openMin) {
    if (openMin != null && nowMin < openMin) return null
    return closeMin > nowMin ? closeMin - nowMin : null
  }
  if (closeMin < openMin) {
    if (nowMin >= openMin) return (1440 - nowMin) + closeMin
    if (nowMin < closeMin) return closeMin - nowMin
    return null
  }
  return null
}

function rupeeText(paise) {
  return `₹${(Number(paise || 0) / 100).toFixed(paise % 100 ? 2 : 0)}`
}

function matchesCravingAlert(alert, item) {
  const kw = String(alert.keywordNorm || alert.keyword || '').trim().toLowerCase()
  if (kw.length < 2) return false
  const haystack = `${item.name || ''} ${item.brand || ''} ${item.category || ''}`.toLowerCase()
  const tokens = kw.split(/\s+/).filter(Boolean)
  if (!tokens.every(t => haystack.includes(t))) return false
  const discount = item.originalPaise > 0 ? Math.floor(100 * (item.originalPaise - item.pricePaise) / item.originalPaise) : 0
  if (discount < Number(alert.minDiscount ?? 40)) return false
  if (alert.latitude != null && alert.longitude != null && (item.shopLat !== 0 || item.shopLng !== 0)) {
    return haversineKm(alert.latitude, alert.longitude, item.shopLat, item.shopLng) <= Number(alert.radiusKm ?? 5)
  }
  return !alert.locality || !item.shopLocality || alert.locality.toLowerCase() === String(item.shopLocality).toLowerCase()
}

export async function enqueueCravingAlerts(db, batchId, now = Date.now()) {
  const batch = await db.prepare(`
    SELECT b.id, b.shop_id AS shopId, p.name, p.brand, p.category, b.price_paise AS pricePaise,
      b.original_paise AS originalPaise, b.stock, b.suspended, b.moderation_status AS moderationStatus,
      b.pickup_until AS pickupUntil, s.verified AS shopVerified, s.locality AS shopLocality,
      s.latitude AS shopLat, s.longitude AS shopLng
    FROM batches b
    JOIN products p ON p.id=b.product_id
    JOIN shops s ON s.id=b.shop_id
    WHERE b.id=?
  `).bind(batchId).first()
  if (!batch || !batch.shopVerified || batch.suspended || batch.moderationStatus !== 'approved' || batch.stock <= 0 || batch.pickupUntil <= now) {
    return 0
  }
  const { results: alerts } = await db.prepare(`
    SELECT a.user_id AS userId, a.keyword, a.keyword_norm AS keywordNorm, a.latitude, a.longitude,
      a.locality, a.radius_km AS radiusKm, a.min_discount AS minDiscount
    FROM craving_alerts a
    WHERE COALESCE((SELECT drop_alerts FROM notification_preferences WHERE user_id=a.user_id), 1) = 1
      AND EXISTS (SELECT 1 FROM push_devices d WHERE d.user_id=a.user_id)
  `).all()
  const matched = alerts.filter(alert => matchesCravingAlert(alert, batch))
  if (!matched.length) return 0
  await db.batch(matched.map(alert => db.prepare(`
    INSERT INTO promo_alerts(kind, user_id, shop_id, batch_id, keyword, old_price_paise, new_price_paise, created_at)
    VALUES('craving', ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, batch_id, kind) DO NOTHING
  `).bind(alert.userId, batch.shopId, batch.id, alert.keyword, batch.originalPaise, batch.pricePaise, now)))
  return matched.length
}

export async function triggerHappyHourDrops(db, now = Date.now()) {
  const { results: candidates } = await db.prepare(`
    SELECT b.id, b.shop_id AS shopId, p.name, p.brand, p.category, b.price_paise AS pricePaise,
      b.original_paise AS originalPaise, b.happy_hour_extra_pct AS extraPct,
      b.happy_hour_lead_mins AS leadMins, b.pickup_until AS pickupUntil,
      s.locality AS shopLocality, s.latitude AS shopLat, s.longitude AS shopLng,
      (SELECT a.address_json FROM merchant_applications a WHERE a.shop_id=s.id ORDER BY a.created_at, a.id LIMIT 1) AS addressJson
    FROM batches b
    JOIN products p ON p.id=b.product_id
    JOIN shops s ON s.id=b.shop_id
    WHERE b.happy_hour_enabled=1 AND b.happy_hour_triggered_at IS NULL
      AND b.suspended=0 AND b.moderation_status='approved' AND b.stock>0
      AND b.pickup_until>? AND s.verified=1
    LIMIT 50
  `).bind(now).all()

  let triggeredCount = 0
  for (const item of candidates) {
    const leadMins = Math.min(2880, Math.max(15, Number(item.leadMins) || happyHourWindowMins))
    const minsToClose = minutesUntilShopClose(item.addressJson, now)
    const minsToPickup = Math.ceil((item.pickupUntil - now) / 60_000)
    const inPickupWindow = minsToPickup > 0 && minsToPickup <= leadMins
    const inCloseWindow = leadMins <= happyHourWindowMins && minsToClose != null && minsToClose > 0 && minsToClose <= leadMins
    if (!inCloseWindow && !inPickupWindow) continue

    const minsLeft = Math.max(1, inCloseWindow ? Math.min(minsToClose, minsToPickup) : minsToPickup)
    const rawSlashed = Math.max(100, Math.round(item.pricePaise * (100 - item.extraPct) / 100))
    const maxAllowed = Math.floor((item.originalPaise * 85) / 100)
    const newPrice = Math.min(rawSlashed, maxAllowed)
    if (newPrice >= item.pricePaise || newPrice < 100 || 100 * (item.originalPaise - newPrice) < 15 * item.originalPaise) {
      continue
    }

    const updated = await db.prepare(`
      UPDATE batches
      SET price_paise=?, happy_hour_original_paise=?, happy_hour_triggered_at=?
      WHERE id=? AND happy_hour_enabled=1 AND happy_hour_triggered_at IS NULL AND suspended=0 AND stock>0
      RETURNING id
    `).bind(newPrice, item.pricePaise, now, item.id).first()
    if (!updated) continue
    triggeredCount++

    const { results: followers } = await db.prepare(`
      SELECT f.user_id AS userId, f.latitude, f.longitude, f.radius_km AS radiusKm
      FROM shop_follows f
      WHERE f.shop_id=?
        AND COALESCE((SELECT drop_alerts FROM notification_preferences WHERE user_id=f.user_id), 1) = 1
        AND EXISTS (SELECT 1 FROM push_devices d WHERE d.user_id=f.user_id)
    `).bind(item.shopId).all()

    const { results: cravers } = await db.prepare(`
      SELECT a.user_id AS userId, a.keyword, a.keyword_norm AS keywordNorm, a.latitude, a.longitude,
        a.locality, a.radius_km AS radiusKm, a.min_discount AS minDiscount
      FROM craving_alerts a
      WHERE COALESCE((SELECT drop_alerts FROM notification_preferences WHERE user_id=a.user_id), 1) = 1
        AND EXISTS (SELECT 1 FROM push_devices d WHERE d.user_id=a.user_id)
    `).all()

    const recipientIds = new Set()
    for (const f of followers) {
      if (f.latitude != null && f.longitude != null && f.radiusKm != null && (item.shopLat !== 0 || item.shopLng !== 0)) {
        if (haversineKm(f.latitude, f.longitude, item.shopLat, item.shopLng) > f.radiusKm) continue
      }
      recipientIds.add(f.userId)
    }
    const slashedDeal = { ...item, pricePaise: newPrice }
    for (const cr of cravers) {
      if (matchesCravingAlert(cr, slashedDeal)) recipientIds.add(cr.userId)
    }
    if (recipientIds.size) {
      await db.batch([...recipientIds].map(userId => db.prepare(`
        INSERT INTO promo_alerts(kind, user_id, shop_id, batch_id, old_price_paise, new_price_paise, mins_left, created_at)
        VALUES('happy_hour', ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, batch_id, kind) DO NOTHING
      `).bind(userId, item.shopId, item.id, item.pricePaise, newPrice, minsLeft, now)))
    }
  }
  return triggeredCount
}

export async function sendPendingPromoAlerts(env, now = Date.now()) {
  if (env.ENABLE_PUSH !== '1') return
  const lease = now + 120_000
  const { results: alerts } = await env.DB.prepare(`
    UPDATE promo_alerts SET push_lease_until=?, push_attempts=push_attempts+1
    WHERE id IN (
      SELECT id FROM promo_alerts WHERE push_state='pending' AND push_lease_until<=? ORDER BY id LIMIT 30
    )
    RETURNING id, kind, user_id AS userId, shop_id AS shopId, batch_id AS batchId, keyword,
      old_price_paise AS oldPricePaise, new_price_paise AS newPricePaise, mins_left AS minsLeft, push_attempts AS pushAttempts
  `).bind(lease, now).all()

  for (const alert of alerts) {
    const info = await env.DB.prepare(`
      SELECT p.name, b.price_paise AS pricePaise, b.original_paise AS originalPaise,
        b.stock, b.suspended, b.moderation_status AS moderationStatus, b.pickup_until AS pickupUntil,
        s.name AS shopName, s.verified AS shopVerified
      FROM batches b
      JOIN products p ON p.id=b.product_id
      JOIN shops s ON s.id=b.shop_id
      WHERE b.id=?
    `).bind(alert.batchId).first()

    if (!info || !info.shopVerified || info.suspended || info.moderationStatus !== 'approved' || info.stock <= 0 || info.pickupUntil <= now) {
      await env.DB.prepare("UPDATE promo_alerts SET push_state='skipped' WHERE id=? AND push_lease_until=?").bind(alert.id, lease).run()
      continue
    }

    const { results: registered } = await env.DB.prepare(`
      SELECT token FROM push_devices WHERE user_id=?
      AND COALESCE((SELECT drop_alerts FROM notification_preferences WHERE user_id=?), 1) = 1
      ORDER BY updated_at DESC LIMIT 10
    `).bind(alert.userId, alert.userId).all()

    if (registered.length) {
      await env.DB.batch(registered.map(({ token }) => env.DB.prepare(
        "INSERT INTO promo_alert_deliveries(alert_id, token, state, attempts) VALUES(?, ?, 'pending', 0) ON CONFLICT(alert_id, token) DO NOTHING"
      ).bind(alert.id, token)))
    }

    const { results: devices } = await env.DB.prepare(`
      SELECT d.token FROM promo_alert_deliveries d
      WHERE d.alert_id=? AND d.state='pending' AND d.attempts<?
        AND d.token IN (SELECT token FROM push_devices WHERE user_id=?)
        AND COALESCE((SELECT drop_alerts FROM notification_preferences WHERE user_id=?), 1) = 1
    `).bind(alert.id, maxAttempts, alert.userId, alert.userId).all()

    const newRupees = rupeeText(alert.newPricePaise ?? info.pricePaise)
    const oldRupees = rupeeText(alert.oldPricePaise ?? info.originalPaise)
    const discount = info.originalPaise > 0 ? Math.floor(100 * (info.originalPaise - info.pricePaise) / info.originalPaise) : 0
    const title = alert.kind === 'happy_hour'
      ? `Happy Hour Rush at ${info.shopName}`
      : `Craving alert: ${alert.keyword || info.name}`
    const timeWindowText = (alert.minsLeft ?? 45) > 90
      ? `${Math.max(2, Math.round((alert.minsLeft ?? 120) / 60))} hrs`
      : `${alert.minsLeft ?? 45} mins`
    const body = alert.kind === 'happy_hour'
      ? `${info.shopName} just slashed ${info.name} from ${oldRupees} to ${newRupees} for the last ${timeWindowText}`
      : `${info.shopName} dropped ${info.name} at ${rupeeText(info.pricePaise)} (${discount}% off) near you`

    const retryable = devices.length ? await dispatchDevices(env, {
      deliveryTable: 'promo_alert_deliveries', fkColumn: 'alert_id', recordId: alert.id,
      userId: alert.userId, title, body, data: {
        batchId: alert.batchId,
        shopId: alert.shopId,
        kind: alert.kind,
        url: `lastcart://deal/${encodeURIComponent(alert.batchId)}`,
      }, devices,
    }) : false

    const remaining = await env.DB.prepare(
      "SELECT count(*) AS count FROM promo_alert_deliveries WHERE alert_id=? AND state='pending'"
    ).bind(alert.id).first()
    if (retryable && (remaining?.count ?? 0) > 0 && alert.pushAttempts < maxAttempts) continue
    const sent = await env.DB.prepare(
      "SELECT count(*) AS submitted FROM promo_alert_deliveries WHERE alert_id=? AND state='submitted'"
    ).bind(alert.id).first()
    const finalState = (remaining?.count ?? 0) === 0 && (sent?.submitted ?? 0) === 0 && registered.length > 0 ? 'failed' : 'submitted'
    await env.DB.prepare('UPDATE promo_alerts SET push_state=? WHERE id=? AND push_lease_until=?')
      .bind(finalState, alert.id, lease).run()
  }
}

const billingPlanNames = {
  monthly: 'Pro Monthly Pass (30 Days)',
  yearly: 'Pro Annual Pass (365 Days)',
  item: 'Listing Credit',
}

/**
 * Fires an immediate Expo Push notification to the shopkeeper's registered device(s) when a plan or credit activates.
 * @param {any} db
 * @param {any} env
 * @param {{ shopId: string, ownerUserId?: string, plan: string, expiresAt?: number | null, reference?: string }} details
 * @param {typeof fetch} [fetcher]
 */
export async function sendBillingPlanPush(db, env, {
  shopId, ownerUserId = '', plan, expiresAt = null, reference = '',
}, fetcher = fetch) {
  if (env?.ENABLE_PUSH !== '1') return false
  const [shopRow, devicesRes] = await Promise.all([
    db.prepare('SELECT name FROM shops WHERE id=?').bind(shopId).first().catch(() => null),
    db.prepare(`
      SELECT DISTINCT token, user_id AS userId FROM push_devices
      WHERE user_id = ?1
        OR user_id IN (SELECT owner_id FROM merchant_billing_owners WHERE shop_id = ?2)
        OR user_id IN (SELECT user_id FROM merchant_memberships WHERE shop_id = ?2 AND enabled = 1)
      ORDER BY updated_at DESC LIMIT 10
    `).bind(ownerUserId || '', shopId).all().catch(() => ({ results: [] })),
  ])
  const devices = devicesRes?.results ?? []
  if (!devices.length) return false

  const shopName = shopRow?.name || 'your shop'
  const planTitle = billingPlanNames[plan] || 'Shop Plan'
  let untilText = ''
  if (expiresAt) {
    try {
      untilText = ' Valid until ' + new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata', dateStyle: 'medium',
      }).format(new Date(expiresAt)) + '.'
    } catch {}
  }
  const title = plan === 'item' ? 'Listing credit added' : `${planTitle} active`
  const body = plan === 'item'
    ? `1 extra listing credit is now ready on ${shopName} (${reference || 'LastCart Web Billing'}).`
    : `${planTitle} is now active on ${shopName}.${untilText} Tap to view billing.`

  try {
    const response = await fetcher('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(env.EXPO_PUSH_ACCESS_TOKEN && { Authorization: `Bearer ${env.EXPO_PUSH_ACCESS_TOKEN}` }),
      },
      body: JSON.stringify(devices.map(({ token }) => ({
        to: token,
        title,
        body,
        data: {
          type: 'billing_activated',
          shopId,
          plan,
          reference,
          url: 'lastcart://shopkeeper?tab=billing&billing=paid',
        },
        ttl: 3600,
      }))),
      signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) return false
    const payload = await response.json().catch(() => null)
    const tickets = payload?.data
    if (Array.isArray(tickets)) {
      const dead = []
      for (let i = 0; i < devices.length && i < tickets.length; i++) {
        if (tickets[i]?.details?.error === 'DeviceNotRegistered') {
          dead.push(db.prepare('DELETE FROM push_devices WHERE token=? AND user_id=?').bind(devices[i].token, devices[i].userId))
        }
      }
      if (dead.length) await db.batch(dead).catch(() => {})
    }
    return true
  } catch {
    return false
  }
}
