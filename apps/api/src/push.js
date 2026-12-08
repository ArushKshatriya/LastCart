const copy = {
  reserved: 'Your pickup has been reserved.',
  collected: 'Your pickup was marked collected.',
  cancelled: 'Your pickup has been cancelled.',
  expired: 'Your pickup reservation has expired.',
}
export const pushToken = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,160}\]$/

export async function sendPendingPush(env, now = Date.now()) {
  if (env.ENABLE_PUSH !== '1') return
  const lease = now + 120_000
  const { results: events } = await env.DB.prepare(`
    UPDATE notifications SET push_lease_until=?
    WHERE id IN (SELECT id FROM notifications WHERE push_state='pending' AND push_lease_until<=?
      ORDER BY id LIMIT 30)
    RETURNING id,user_id,order_id,event,created_at
  `).bind(lease, now).all()
  for (const event of events) {
    const { results: devices } = await env.DB.prepare(`
      SELECT token FROM push_devices WHERE user_id=? AND updated_at<=?
      AND COALESCE((SELECT pickup_updates FROM notification_preferences WHERE user_id=?),1)=1
      ORDER BY updated_at DESC LIMIT 10
    `).bind(event.user_id, event.created_at, event.user_id).all()
    if (devices.length) {
      try {
        const response = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(env.EXPO_PUSH_ACCESS_TOKEN && { Authorization: `Bearer ${env.EXPO_PUSH_ACCESS_TOKEN}` }),
          },
          body: JSON.stringify(devices.map(({ token }) => ({
            to: token, title: 'LastCart', body: copy[event.event], data: { orderId: event.order_id }, ttl: 3600,
          }))),
        })
        if (!response.ok) continue
        const { data } = await response.json()
        if (!Array.isArray(data) || data.length !== devices.length) continue
        await Promise.all(devices.map(({ token }, index) => data[index]?.details?.error === 'DeviceNotRegistered'
          ? env.DB.prepare('DELETE FROM push_devices WHERE token=? AND user_id=?').bind(token, event.user_id).run()
          : undefined))
        if (data.some(ticket => ticket?.details?.error === 'MessageRateExceeded')) continue
      } catch { continue }
    }
    await env.DB.prepare("UPDATE notifications SET push_state='submitted' WHERE id=? AND push_lease_until=?")
      .bind(event.id, lease).run()
  }
}
