import { pickupShortCode } from './crypto.js'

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
    let data = { orderId: event.order_id, event: event.event, type: event.event }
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
      data: { batchId: alert.batch_id, shopId: alert.shop_id }, devices,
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
