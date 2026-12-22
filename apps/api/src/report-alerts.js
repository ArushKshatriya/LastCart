const labels = {
  item_unavailable: 'Item not available', item_damaged: 'Item damaged', item_expired: 'Item already expired',
  wrong_price: 'Promised price not honoured', listing_inaccurate: 'Incorrect listing details',
  unsafe_product: 'Food safety issue', date_mismatch: 'Incorrect date', other: 'Other',
}
const cleanText = value => String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')

export async function sendModerationAlerts(env, fetcher = fetch) {
  if (!env.RESEND_API_KEY || !env.AUTH_EMAIL_FROM || !env.REPORT_ALERT_EMAIL) return
  const now = Date.now()
  const { results } = await env.DB.prepare(`
    UPDATE moderation_alerts SET lease_until=? WHERE batch_id IN (
      SELECT batch_id FROM moderation_alerts WHERE sent_at IS NULL AND lease_until<=? ORDER BY created_at LIMIT 10
    ) RETURNING batch_id AS batchId,reason,notes,lease_until AS leaseUntil
  `).bind(now + 600_000, now).all()
  for (const alert of results) {
    try {
      const batch = await env.DB.prepare(`
        SELECT p.name,s.name AS shop,s.id AS shopId FROM batches b
        JOIN products p ON p.id=b.product_id JOIN shops s ON s.id=b.shop_id WHERE b.id=?
      `).bind(alert.batchId).first()
      if (!batch) {
        await env.DB.prepare('UPDATE moderation_alerts SET sent_at=? WHERE batch_id=? AND lease_until=?')
          .bind(Date.now(), alert.batchId, alert.leaseUntil).run()
        continue
      }
      const response = await fetcher('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json',
          'Idempotency-Key': `listing-hidden-${alert.batchId}`,
        },
        body: JSON.stringify({
          from: env.AUTH_EMAIL_FROM, to: [env.REPORT_ALERT_EMAIL], subject: 'LastCart listing hidden after repeated reports',
          text: `Two verified accounts reported the same issue. The listing was hidden.\n\nItem: ${cleanText(batch.name)}\nShop: ${cleanText(batch.shop)}\nShop ID: ${cleanText(batch.shopId)}\nListing ID: ${cleanText(alert.batchId)}\nReason: ${labels[alert.reason] ?? cleanText(alert.reason)}\n\n${cleanText(alert.notes)}`,
        }),
        signal: AbortSignal.timeout(8000),
      })
      if (!response.ok) continue
      await env.DB.prepare('UPDATE moderation_alerts SET sent_at=? WHERE batch_id=? AND lease_until=?')
        .bind(Date.now(), alert.batchId, alert.leaseUntil).run()
    } catch {
      // The next scheduled run retries after the lease expires.
    }
  }
}
