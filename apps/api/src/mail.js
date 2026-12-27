/**
 * Sends a transactional email over HTTPS using either:
 * 1) Free Gmail Web App webhook (Google Apps Script: MAIL_WEBHOOK_URL + MAIL_WEBHOOK_TOKEN — zero domain required), or
 * 2) Resend REST API (RESEND_API_KEY + AUTH_EMAIL_FROM).
 *
 * @param {any} env
 * @param {{ to: string, subject: string, text: string, html?: string, senderName?: string, idempotencyKey?: string }} message
 * @param {typeof fetch} [fetcher]
 * @returns {Promise<boolean>}
 */
export async function sendTransactionalEmail(
  env,
  { to, subject, text, html = '', senderName = 'LastCart', idempotencyKey = '' },
  fetcher = fetch,
) {
  const recipient = String(to || '').trim()
  if (!recipient) return false

  if (env?.MAIL_WEBHOOK_URL && env?.MAIL_WEBHOOK_TOKEN) {
    try {
      const response = await fetcher(String(env.MAIL_WEBHOOK_URL).trim(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: String(env.MAIL_WEBHOOK_TOKEN),
          to: recipient,
          name: senderName,
          subject,
          body: text,
          ...(html ? { htmlBody: html } : {}),
        }),
        signal: AbortSignal.timeout(8000),
      })
      if (!response.ok) return false
      const payload = await response.json().catch(() => null)
      return payload?.status !== 'error'
    } catch {
      return false
    }
  }

  if (env?.RESEND_API_KEY && env?.AUTH_EMAIL_FROM) {
    try {
      const response = await fetcher('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: JSON.stringify({
          from: env.AUTH_EMAIL_FROM,
          to: [recipient],
          subject,
          text,
          ...(html ? { html } : {}),
        }),
        signal: AbortSignal.timeout(6000),
      })
      return response.ok
    } catch {
      return false
    }
  }

  return false
}
