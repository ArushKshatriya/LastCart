import QRCodeCore from 'qrcode/lib/core/qrcode.js'
import QrSvgRenderer from 'qrcode/lib/renderer/svg-tag.js'
import { digest, equalSecrets, sessionToken } from './crypto.js'
import { sendTransactionalEmail } from './mail.js'
import { sendBillingPlanPush } from './push.js'

export const listingPlans = {
  monthly: { pricePaise: 199900, days: 30 },
  yearly: { pricePaise: 1999900, days: 365 },
  item: { pricePaise: 4900, days: null },
}

const day = 86_400_000
const portalTtlMs = 15 * 60_000
const billingHubTtlMs = 30 * 60_000
const encoder = new TextEncoder()

const planLabelMap = {
  monthly: 'Pro Monthly Plan (30 Days Unlimited)',
  yearly: 'Pro Yearly Plan (365 Days Unlimited)',
  item: 'Single Listing Credit (Never Expires)',
}

const escHtml = raw => String(raw ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

function formatReceiptInr(paise) {
  return '₹' + (Number(paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })
}

function formatReceiptIst(ms) {
  if (!ms) return 'Never expires (1 paid listing credit)'
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
    }).format(new Date(ms)) + ' IST'
  } catch {
    return new Date(ms).toISOString()
  }
}

export async function sendPlanReceiptEmail(db, env, {
  shopId, ownerEmail = '', ownerUserId = '', plan, amountPaise = null, expiresAt = null,
  paymentId = '', reference = '', purchasedAt = Date.now(), autopay = false, kindLabel = 'Web Payment',
}) {
  const hasMail = Boolean((env?.MAIL_WEBHOOK_URL && env?.MAIL_WEBHOOK_TOKEN) || (env?.RESEND_API_KEY && env?.AUTH_EMAIL_FROM))
  if (!hasMail) return false
  const profile = (!ownerEmail || !shopId) ? await resolveBillingProfile(db, shopId).catch(() => null) : null
  const shopRow = await db.prepare('SELECT name, locality FROM shops WHERE id=?').bind(shopId).first().catch(() => null)
  const recipient = (ownerEmail || profile?.ownerEmail || '').trim()
  if (!recipient) return false

  const shopName = shopRow?.name || profile?.shopName || shopId
  const shopLocality = shopRow?.locality || profile?.shopLocality || ''
  const shopDisplay = shopLocality ? `${shopName} · ${shopLocality}` : shopName
  const planTitle = planLabelMap[plan] || plan
  const finalAmountPaise = amountPaise ?? listingPlans[plan]?.pricePaise ?? 0
  const amountText = formatReceiptInr(finalAmountPaise)
  const activatedText = formatReceiptIst(purchasedAt)
  const validUntilText = formatReceiptIst(expiresAt)
  const portalOrigin = (env.BETTER_AUTH_URL || 'https://lastcart.pages.dev').replace(/\/$/, '')
  const receiptRef = reference || (paymentId ? `rzp_${paymentId}` : `grant_${purchasedAt}`)
  const modeText = autopay ? 'UPI Autopay Subscription' : kindLabel

  const subject = `LastCart Plan Active — ${planTitle} (${shopName})`
  const text = [
    `Your LastCart plan is now active!`,
    ``,
    `Account: ${recipient}${ownerUserId ? ` (${ownerUserId})` : ''}`,
    `Shop: ${shopDisplay}`,
    `Shop ID: ${shopId}`,
    `Plan: ${planTitle}`,
    `Amount: ${amountText} (${modeText})`,
    ...(paymentId ? [`Payment ID: ${paymentId}`] : []),
    `Reference: ${receiptRef}`,
    `Activated: ${activatedText}`,
    `Valid Until: ${validUntilText}`,
    ``,
    `Manage billing & view history anytime: ${portalOrigin}/billing`,
    `Terms: ${portalOrigin}/terms · Privacy Policy: ${portalOrigin}/privacy`,
  ].join('\n')

  const html = `<!doctype html><div style="background:#080908;color:#f2f1e8;font:15px/1.55 system-ui,-apple-system,sans-serif;max-width:520px;margin:20px auto;padding:22px;border-radius:18px">
    <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:#c8e337;color:#080908;font-size:11px;font-weight:800;letter-spacing:.06em">PLAN ACTIVATED</div>
    <h1 style="margin:12px 0 6px;font-size:22px;color:#c8e337">${escHtml(planTitle)}</h1>
    <p style="margin:0 0 16px;color:#aaae9f">Your subscription or listing credit is unlocked on LastCart.</p>
    <div style="background:#141711;border-radius:14px;padding:14px;display:grid;gap:8px">
      <div><span style="color:#aaae9f;font-size:12px">Account:</span> <strong>${escHtml(recipient)}</strong></div>
      <div><span style="color:#aaae9f;font-size:12px">Shop:</span> <strong>${escHtml(shopDisplay)}</strong></div>
      <div><span style="color:#aaae9f;font-size:12px">Shop ID:</span> <code>${escHtml(shopId)}</code></div>
      <div><span style="color:#aaae9f;font-size:12px">Amount:</span> <strong>${escHtml(amountText)}</strong> (${escHtml(modeText)})</div>
      ${paymentId ? `<div><span style="color:#aaae9f;font-size:12px">Payment ID:</span> <code>${escHtml(paymentId)}</code></div>` : ''}
      <div><span style="color:#aaae9f;font-size:12px">Reference:</span> <code>${escHtml(receiptRef)}</code></div>
      <div><span style="color:#aaae9f;font-size:12px">Activated:</span> <strong>${escHtml(activatedText)}</strong></div>
      <div><span style="color:#aaae9f;font-size:12px">Valid Until:</span> <strong style="color:#c8e337">${escHtml(validUntilText)}</strong></div>
    </div>
    <p style="margin:16px 0 0"><a href="${escHtml(portalOrigin)}/billing" style="display:inline-block;padding:11px 16px;border-radius:12px;background:#c8e337;color:#080908;font-weight:800;text-decoration:none">View Billing Hub</a></p>
    <p style="margin:14px 0 0;font-size:12px;color:#aaae9f"><a href="${escHtml(portalOrigin)}/terms" style="color:#bcabff">Terms</a> · <a href="${escHtml(portalOrigin)}/privacy" style="color:#bcabff">Privacy Policy</a></p>
  </div>`

  return sendTransactionalEmail(env, {
    to: recipient,
    subject,
    text,
    html,
    senderName: 'LastCart Billing',
    idempotencyKey: `billing-receipt-${receiptRef}`,
  })
}

export async function sendPlanActivationNotifications(db, env, details) {
  await Promise.allSettled([
    sendPlanReceiptEmail(db, env, details),
    sendBillingPlanPush(db, env, details),
  ])
}

const toHex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')

async function hmacSha256Hex(secret, payload) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(payload)))
}

function basicAuthHeader(keyId, keySecret) {
  const encoded = btoa(`${keyId}:${keySecret}`)
  return `Basic ${encoded}`
}

export function directUpiConfig(env) {
  const vpa = String(env?.UPI_VPA || '').trim()
  const number = String(env?.UPI_NUMBER || '').trim()
  const payeeName = String(env?.UPI_PAYEE_NAME || 'LastCart').trim() || 'LastCart'
  const adminEmail = String(env?.BILLING_ADMIN_EMAIL || '').trim()
  return {
    enabled: Boolean(vpa && vpa.includes('@')),
    vpa,
    number,
    payeeName,
    adminEmail,
  }
}

export function buildUpiPaymentDetails({ vpa, number = '', payeeName = 'LastCart', amountPaise, shopName = 'LastCart Shop', plan = 'monthly', sessionId = '' }) {
  const shortRef = 'LC-' + String(sessionId || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase()
  const amountText = (Number(amountPaise || 0) / 100).toFixed(2)
  const cleanShop = String(shopName || 'Shop').replace(/[^a-zA-Z0-9 .-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 22)
  const noteText = `${shortRef} ${String(plan || '').toUpperCase()} ${cleanShop}`.trim().slice(0, 50)
  const params = new URLSearchParams({
    pa: vpa,
    pn: payeeName || 'LastCart',
    am: amountText,
    cu: 'INR',
    tn: noteText,
  })
  const upiUri = `upi://pay?${params.toString()}`
  let qrSvg = ''
  try {
    const qr = QRCodeCore.create(upiUri, { errorCorrectionLevel: 'M' })
    qrSvg = QrSvgRenderer.render(qr, { margin: 2, width: 220 })
  } catch {}
  return {
    vpa,
    number,
    payeeName: payeeName || 'LastCart',
    noteRef: shortRef,
    noteText,
    amountText,
    upiUri,
    qrSvg,
  }
}

export function razorpayConfigured(env) {
  return Boolean(env?.RAZORPAY_KEY_ID && env?.RAZORPAY_KEY_SECRET)
}

export function razorpayAutopayPlanId(env, plan) {
  if (plan === 'monthly') return env?.RAZORPAY_PLAN_MONTHLY?.trim() || null
  if (plan === 'yearly') return env?.RAZORPAY_PLAN_YEARLY?.trim() || null
  return null
}

export function sanitizeReturnUrl(raw, fallbackOrigin = 'https://lastcart.pages.dev') {
  if (!raw || typeof raw !== 'string') return 'lastcart://shopkeeper?billing=paid'
  const trimmed = raw.trim()
  if (/^(lastcart|exp):\/\/[a-zA-Z0-9._~:/?#[\]@!$&'()*+,;=%-]*$/.test(trimmed)) {
    return trimmed
  }
  try {
    const parsed = new URL(trimmed)
    const fallback = new URL(fallbackOrigin)
    if (parsed.protocol === 'https:' && parsed.origin === fallback.origin) return parsed.href
  } catch {}
  return 'lastcart://shopkeeper?billing=paid'
}

export async function billingOverview(db, shopId, now = Date.now(), env = undefined) {
  const [info, autopay] = await Promise.all([
    db.prepare(`
      SELECT
        (SELECT count(*) FROM merchant_listing_usage WHERE kind='free' AND owner_id=coalesce(
          (SELECT owner_id FROM merchant_billing_owners WHERE shop_id=?1),
          (SELECT user_id FROM merchant_applications WHERE shop_id=?1 ORDER BY created_at,id LIMIT 1),
          ?1)) AS freeUsed,
        (SELECT max(expires_at) FROM merchant_entitlements WHERE shop_id=?1 AND expires_at>?2) AS activeUntil,
        (SELECT plan FROM merchant_entitlements
          WHERE shop_id=?1 AND expires_at>?2 AND plan IN ('monthly','yearly')
          ORDER BY CASE WHEN plan='yearly' THEN 0 ELSE 1 END, expires_at DESC, created_at DESC LIMIT 1) AS activePlan,
        (SELECT count(*) FROM merchant_entitlements WHERE shop_id=?1 AND plan='item'
          AND reference NOT IN (SELECT entitlement_ref FROM merchant_listing_usage WHERE entitlement_ref IS NOT NULL)) AS credits
    `).bind(shopId, now).first(),
    db.prepare(`
      SELECT id, plan, status, current_end AS currentEnd
      FROM merchant_subscriptions
      WHERE shop_id=?1 AND status IN ('authenticated','active','pending','halted')
      ORDER BY updated_at DESC LIMIT 1
    `).bind(shopId).first().catch(() => null),
  ])
  const directUpi = directUpiConfig(env)
  return {
    plans: listingPlans,
    freeRemaining: Math.max(0, 3 - info.freeUsed),
    activeUntil: info.activeUntil,
    credits: info.credits,
    pro: info.activeUntil != null,
    activePlan: info.activePlan ?? null,
    checkoutAvailable: razorpayConfigured(env),
    autopayAvailable: Boolean(razorpayConfigured(env) && (razorpayAutopayPlanId(env, 'monthly') || razorpayAutopayPlanId(env, 'yearly'))),
    autopay: autopay ?? null,
    directUpiAvailable: directUpi.enabled,
    directUpi: directUpi.enabled ? { vpa: directUpi.vpa, number: directUpi.number, payeeName: directUpi.payeeName } : null,
    webPortalSupported: true,
  }
}

export async function grantPlan(db, shopId, plan, reference, now = Date.now()) {
  const days = listingPlans[plan].days
  return db.prepare(`
    INSERT INTO merchant_entitlements(reference,shop_id,plan,expires_at,created_at)
    SELECT ?1,?2,?3,CASE WHEN ?4 IS NULL THEN NULL
      ELSE max(?5,coalesce((SELECT max(expires_at) FROM merchant_entitlements WHERE shop_id=?2),0))+?4 END,?5
    WHERE EXISTS(SELECT 1 FROM shops WHERE id=?2)
    ON CONFLICT(reference) DO NOTHING
    RETURNING reference,shop_id AS shopId,plan,expires_at AS expiresAt
  `).bind(reference, shopId, plan, days == null ? null : days * day, now).first()
}

export async function resolveBillingProfile(db, shopId, account = null) {
  const shop = await db.prepare('SELECT id, name, locality FROM shops WHERE id=? AND verified=1').bind(shopId).first()
  if (!shop) return null
  const billingOwner = await db.prepare(`
    SELECT owner_id AS ownerId FROM merchant_billing_owners WHERE shop_id=? LIMIT 1
  `).bind(shopId).first()
  const appOwner = await db.prepare(`
    SELECT user_id AS ownerId, email FROM merchant_applications WHERE shop_id=? ORDER BY created_at, id LIMIT 1
  `).bind(shopId).first()
  const ownerUserId = account?.id || billingOwner?.ownerId || appOwner?.ownerId || shop.id
  let ownerEmail = account?.email || appOwner?.email || ''
  if (!ownerEmail && ownerUserId.startsWith('fb_')) {
    const profile = await db.prepare('SELECT email FROM account_profiles WHERE user_id=?').bind(ownerUserId).first()
    ownerEmail = profile?.email || ''
  } else if (!ownerEmail && ownerUserId.startsWith('auth_')) {
    const authUser = await db.prepare('SELECT email FROM auth_user WHERE id=?').bind(ownerUserId.slice(5)).first()
    ownerEmail = authUser?.email || ''
  }
  return {
    shopId: shop.id,
    shopName: shop.name,
    shopLocality: shop.locality,
    ownerUserId,
    ownerEmail,
  }
}

export async function createCheckoutSession(db, env, {
  shopId, account = null, plan, portalOrigin, returnUrl, now = Date.now(),
}) {
  const planSpec = listingPlans[plan]
  if (!planSpec) return { error: 'invalid_plan', status: 400 }
  const profile = await resolveBillingProfile(db, shopId, account)
  if (!profile) return { error: 'verified_shop_required', status: 404 }

  const checkoutId = crypto.randomUUID()
  const portalToken = sessionToken()
  const tokenHash = await digest(portalToken)
  const expiresAt = now + portalTtlMs
  const cleanReturnUrl = sanitizeReturnUrl(returnUrl, portalOrigin)
  const durationDays = planSpec.days
  const amountPaise = planSpec.pricePaise

  let gateway = 'none'
  let gatewayOrderId = null
  let gatewaySubscriptionId = null
  let directUpi = null

  if (razorpayConfigured(env)) {
    const apiBase = (env.RAZORPAY_API_BASE || 'https://api.razorpay.com').replace(/\/$/, '')
    const autopayPlanId = razorpayAutopayPlanId(env, plan)
    if (autopayPlanId && (plan === 'monthly' || plan === 'yearly')) {
      const subRes = await fetch(`${apiBase}/v1/subscriptions`, {
        method: 'POST',
        headers: {
          Authorization: basicAuthHeader(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          plan_id: autopayPlanId,
          total_count: plan === 'yearly' ? 10 : 120,
          quantity: 1,
          customer_notify: 1,
          notes: {
            checkoutSessionId: checkoutId,
            shopId: profile.shopId,
            ownerUserId: profile.ownerUserId,
            plan,
            durationDays: String(durationDays ?? 0),
          },
        }),
        signal: AbortSignal.timeout(8000),
      }).catch(() => null)
      const subData = subRes ? await subRes.json().catch(() => null) : null
      if (!subRes?.ok || !subData?.id) {
        return { error: 'payment_gateway_unavailable', status: 502 }
      }
      gateway = 'razorpay'
      gatewaySubscriptionId = String(subData.id)
    } else {
      const orderRes = await fetch(`${apiBase}/v1/orders`, {
        method: 'POST',
        headers: {
          Authorization: basicAuthHeader(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt: `lc_${checkoutId.replace(/-/g, '').slice(0, 32)}`,
          notes: {
            checkoutSessionId: checkoutId,
            shopId: profile.shopId,
            ownerUserId: profile.ownerUserId,
            plan,
            durationDays: String(durationDays ?? 0),
          },
        }),
        signal: AbortSignal.timeout(8000),
      }).catch(() => null)
      const orderData = orderRes ? await orderRes.json().catch(() => null) : null
      if (!orderRes?.ok || !orderData?.id || orderData.amount !== amountPaise || orderData.currency !== 'INR') {
        return { error: 'payment_gateway_unavailable', status: 502 }
      }
      gateway = 'razorpay'
      gatewayOrderId = String(orderData.id)
    }
  } else {
    const upiCfg = directUpiConfig(env)
    if (upiCfg.enabled) {
      gateway = 'direct_upi'
      directUpi = buildUpiPaymentDetails({
        ...upiCfg,
        amountPaise,
        shopName: profile.shopName,
        plan,
        sessionId: checkoutId,
      })
    }
  }

  await db.prepare(`
    INSERT INTO merchant_checkout_sessions(
      id, token_hash, shop_id, owner_user_id, owner_email, plan, amount_paise, duration_days,
      status, gateway, gateway_order_id, gateway_subscription_id, return_url, created_at, expires_at
    ) VALUES(?,?,?,?,?,?,?,?,'pending',?,?,?,?,?,?)
  `).bind(
    checkoutId, tokenHash, profile.shopId, profile.ownerUserId, profile.ownerEmail,
    plan, amountPaise, durationDays, gateway, gatewayOrderId, gatewaySubscriptionId, cleanReturnUrl, now, expiresAt,
  ).run()

  return {
    id: checkoutId,
    portalUrl: `${portalOrigin.replace(/\/$/, '')}/billing/portal?session=${encodeURIComponent(portalToken)}`,
    expiresAt,
    shopId: profile.shopId,
    shopName: profile.shopName,
    ownerUserId: profile.ownerUserId,
    ownerEmail: profile.ownerEmail,
    plan,
    amountPaise,
    durationDays,
    gateway,
    gatewayOrderId,
    gatewaySubscriptionId,
    autopay: Boolean(gatewaySubscriptionId),
    gatewayConfigured: gateway === 'razorpay',
    directUpiConfigured: gateway === 'direct_upi',
    directUpi,
  }
}

export async function getCheckoutPortalSession(db, token, now = Date.now(), env = undefined) {
  if (!token || typeof token !== 'string' || token.length < 32) return null
  const tokenHash = await digest(token)
  const row = await db.prepare(`
    SELECT c.id, c.shop_id AS shopId, c.owner_user_id AS ownerUserId, c.owner_email AS ownerEmail,
      c.plan, c.amount_paise AS amountPaise, c.duration_days AS durationDays,
      c.status, c.gateway, c.gateway_order_id AS gatewayOrderId, c.gateway_subscription_id AS gatewaySubscriptionId,
      c.gateway_payment_id AS gatewayPaymentId,
      c.granted_expires_at AS grantedExpiresAt, c.return_url AS returnUrl,
      c.created_at AS createdAt, c.expires_at AS expiresAt, c.paid_at AS paidAt,
      s.name AS shopName, s.locality AS shopLocality
    FROM merchant_checkout_sessions c
    JOIN shops s ON s.id = c.shop_id
    WHERE c.token_hash = ?
  `).bind(tokenHash).first()
  if (!row) return null

  const [currentExpiryRow, upiRow] = await Promise.all([
    db.prepare(`
      SELECT max(expires_at) AS activeUntil FROM merchant_entitlements WHERE shop_id=? AND expires_at>?
    `).bind(row.shopId, now).first(),
    db.prepare(`
      SELECT id, utr, note_ref AS noteRef, status, submitted_at AS submittedAt, reviewed_at AS reviewedAt
      FROM direct_upi_requests WHERE checkout_session_id=?
    `).bind(row.id).first().catch(() => null),
  ])
  const currentActiveUntil = currentExpiryRow?.activeUntil ?? null
  const days = listingPlans[row.plan]?.days ?? null
  const projectedActiveUntil = days == null
    ? null
    : Math.max(now, currentActiveUntil ?? 0) + days * day

  const upiCfg = directUpiConfig(env)
  const directUpi = (row.gateway === 'direct_upi' || (!razorpayConfigured(env) && upiCfg.enabled)) && upiCfg.enabled
    ? buildUpiPaymentDetails({
        ...upiCfg,
        amountPaise: row.amountPaise,
        shopName: row.shopName,
        plan: row.plan,
        sessionId: row.id,
      })
    : null

  return {
    ...row,
    expired: row.status === 'pending' && row.expiresAt <= now,
    currentActiveUntil,
    projectedActiveUntil,
    directUpi,
    upiRequest: upiRow ?? null,
  }
}

export async function createBillingPortalHubSession(db, {
  shopId, account = null, portalOrigin, returnUrl = undefined, now = Date.now(),
}) {
  const profile = await resolveBillingProfile(db, shopId, account)
  if (!profile) return { error: 'verified_shop_required', status: 404 }

  const portalId = crypto.randomUUID()
  const portalToken = sessionToken()
  const tokenHash = await digest(portalToken)
  const expiresAt = now + billingHubTtlMs
  const cleanOrigin = portalOrigin.replace(/\/$/, '')
  const cleanReturnUrl = sanitizeReturnUrl(returnUrl, cleanOrigin)

  await db.prepare(`
    INSERT INTO merchant_billing_portals(
      id, token_hash, shop_id, owner_user_id, owner_email, return_url, created_at, expires_at
    ) VALUES(?,?,?,?,?,?,?,?)
  `).bind(
    portalId, tokenHash, profile.shopId, profile.ownerUserId, profile.ownerEmail, cleanReturnUrl, now, expiresAt,
  ).run()

  return {
    id: portalId,
    portalUrl: `${cleanOrigin}/billing?portal=${encodeURIComponent(portalToken)}`,
    expiresAt,
    shopId: profile.shopId,
    shopName: profile.shopName,
    ownerUserId: profile.ownerUserId,
    ownerEmail: profile.ownerEmail,
  }
}

export async function getBillingPortalHubSession(db, env, token, now = Date.now()) {
  if (!token || typeof token !== 'string' || token.length < 32) return null
  const tokenHash = await digest(token)
  const row = await db.prepare(`
    SELECT p.id, p.shop_id AS shopId, p.owner_user_id AS ownerUserId, p.owner_email AS ownerEmail,
      p.return_url AS returnUrl, p.created_at AS createdAt, p.expires_at AS expiresAt,
      s.name AS shopName, s.locality AS shopLocality
    FROM merchant_billing_portals p
    JOIN shops s ON s.id = p.shop_id
    WHERE p.token_hash = ?
  `).bind(tokenHash).first()
  if (!row) return null

  const [overview, historyRows, upiRows] = await Promise.all([
    billingOverview(db, row.shopId, now, env),
    db.prepare(`
      SELECT reference, plan, expires_at AS expiresAt, created_at AS createdAt
      FROM merchant_entitlements
      WHERE shop_id = ?
      ORDER BY created_at DESC, reference DESC
      LIMIT 8
    `).bind(row.shopId).all(),
    db.prepare(`
      SELECT id, plan, amount_paise AS amountPaise, upi_vpa AS upiVpa, utr, note_ref AS noteRef,
        status, submitted_at AS submittedAt, reviewed_at AS reviewedAt
      FROM direct_upi_requests
      WHERE shop_id = ?
      ORDER BY submitted_at DESC, id DESC
      LIMIT 8
    `).bind(row.shopId).all().catch(() => ({ results: [] })),
  ])

  return {
    ...row,
    expired: row.expiresAt <= now,
    overview,
    history: historyRows?.results ?? [],
    upiRequests: upiRows?.results ?? [],
  }
}

export async function selectPlanFromPortalHub(db, env, {
  portalTokenRaw, plan, portalOrigin, now = Date.now(),
}) {
  const portal = await getBillingPortalHubSession(db, env, portalTokenRaw, now)
  if (!portal) return { error: 'portal_session_not_found', status: 404 }
  if (portal.expired) return { error: 'portal_session_expired', status: 410 }

  const checkout = await createCheckoutSession(db, env, {
    shopId: portal.shopId,
    account: { id: portal.ownerUserId, email: portal.ownerEmail },
    plan,
    portalOrigin,
    returnUrl: portal.returnUrl,
    now,
  })
  if (checkout.error) return checkout
  const sessionToken = new URL(checkout.portalUrl).searchParams.get('session') || ''
  return { ...checkout, sessionToken }
}

export async function getBillingReceiptForPortal(db, env, { portalTokenRaw, reference, now = Date.now() }) {
  const portal = await getBillingPortalHubSession(db, env, portalTokenRaw, now)
  if (!portal) return { status: 404, error: 'portal_session_not_found' }
  if (portal.expired) return { status: 410, error: 'portal_session_expired', portal }
  if (!reference || typeof reference !== 'string') return { status: 404, error: 'receipt_not_found', portal }

  const ent = await db.prepare(`
    SELECT reference, plan, expires_at AS expiresAt, created_at AS createdAt
    FROM merchant_entitlements
    WHERE shop_id = ? AND reference = ?
  `).bind(portal.shopId, reference).first()
  if (!ent) return { status: 404, error: 'receipt_not_found', portal }

  const payId = reference.startsWith('rzp_') ? reference.slice(4) : null
  const upiUtr = reference.startsWith('upi_') ? reference.slice(4) : null
  const [checkout, upiReq] = await Promise.all([
    payId
      ? db.prepare(`
          SELECT gateway_payment_id AS paymentId, gateway_subscription_id AS subscriptionId, amount_paise AS amountPaise
          FROM merchant_checkout_sessions
          WHERE shop_id = ? AND gateway_payment_id = ?
          LIMIT 1
        `).bind(portal.shopId, payId).first()
      : null,
    upiUtr
      ? db.prepare(`
          SELECT utr, amount_paise AS amountPaise, note_ref AS noteRef
          FROM direct_upi_requests
          WHERE shop_id = ? AND utr = ? AND status = 'approved'
          LIMIT 1
        `).bind(portal.shopId, upiUtr).first().catch(() => null)
      : null,
  ])

  const isAdminGrant = reference.startsWith('admin_')
  const amountPaise = checkout?.amountPaise ?? upiReq?.amountPaise ?? (isAdminGrant ? 0 : (listingPlans[ent.plan]?.pricePaise ?? 0))
  const kindLabel = checkout?.subscriptionId
    ? 'UPI Autopay Subscription'
    : (checkout
      ? 'Web Checkout (Razorpay)'
      : (upiUtr ? 'Direct UPI Transfer' : (isAdminGrant ? 'Admin Plan Grant' : 'Plan Entitlement')))

  return {
    status: 200,
    portal,
    receipt: {
      reference: ent.reference,
      plan: ent.plan,
      planLabel: planLabelMap[ent.plan] || ent.plan,
      amountPaise,
      paymentId: checkout?.paymentId ?? payId ?? upiReq?.utr ?? upiUtr ?? '',
      kindLabel,
      createdAt: ent.createdAt,
      expiresAt: ent.expiresAt,
      active: Boolean(ent.expiresAt == null || ent.expiresAt > now),
    },
  }
}

async function completeCheckoutGrant(db, session, paymentId, now = Date.now(), env = undefined) {
  if (session.status === 'paid') {
    return {
      alreadyPaid: true,
      shopId: session.shopId,
      ownerUserId: session.ownerUserId,
      plan: session.plan,
      expiresAt: session.grantedExpiresAt ?? null,
      paymentId: session.gatewayPaymentId ?? paymentId,
    }
  }

  const claimed = await db.prepare(`
    UPDATE merchant_checkout_sessions
    SET status='paid', gateway_payment_id=?, paid_at=?
    WHERE id=? AND status='pending'
    RETURNING id
  `).bind(paymentId, now, session.id).first()

  if (!claimed) {
    const fresh = await db.prepare(`
      SELECT status, granted_expires_at AS grantedExpiresAt, gateway_payment_id AS gatewayPaymentId
      FROM merchant_checkout_sessions WHERE id=?
    `).bind(session.id).first()
    if (fresh?.status === 'paid') {
      return {
        alreadyPaid: true,
        shopId: session.shopId,
        ownerUserId: session.ownerUserId,
        plan: session.plan,
        expiresAt: fresh.grantedExpiresAt ?? null,
        paymentId: fresh.gatewayPaymentId ?? paymentId,
      }
    }
    return null
  }

  const reference = `rzp_${paymentId}`
  try {
    const granted = await grantPlan(db, session.shopId, session.plan, reference, now)
    if (!granted) {
      const existingEnt = await db.prepare(`
        SELECT expires_at AS expiresAt FROM merchant_entitlements WHERE reference=?
      `).bind(reference).first()
      await db.prepare('UPDATE merchant_checkout_sessions SET granted_expires_at=? WHERE id=?')
        .bind(existingEnt?.expiresAt ?? null, session.id).run()
      return {
        alreadyPaid: true,
        shopId: session.shopId,
        ownerUserId: session.ownerUserId,
        plan: session.plan,
        expiresAt: existingEnt?.expiresAt ?? null,
        paymentId,
      }
    }
    await db.batch([
      db.prepare('UPDATE merchant_checkout_sessions SET granted_expires_at=? WHERE id=?')
        .bind(granted.expiresAt ?? null, session.id),
      db.prepare('INSERT INTO audit_logs(shop_id,entity_id,event,detail,created_at) VALUES(?,?,?,?,?)')
        .bind(
          session.shopId,
          session.id,
          'billing_checkout_paid',
          `${session.plan}:${session.ownerUserId}:${paymentId}:${session.durationDays ?? 'credit'}`,
          now,
        ),
    ])
    await sendPlanActivationNotifications(db, env, {
      shopId: session.shopId,
      ownerEmail: session.ownerEmail,
      ownerUserId: session.ownerUserId,
      plan: session.plan,
      amountPaise: session.amountPaise,
      expiresAt: granted.expiresAt ?? null,
      paymentId,
      reference,
      purchasedAt: now,
      autopay: Boolean(session.gatewaySubscriptionId),
    })
    return {
      alreadyPaid: false,
      shopId: session.shopId,
      ownerUserId: session.ownerUserId,
      plan: session.plan,
      expiresAt: granted.expiresAt ?? null,
      paymentId,
    }
  } catch (error) {
    await db.prepare(`
      UPDATE merchant_checkout_sessions
      SET status='pending', gateway_payment_id=NULL, paid_at=NULL
      WHERE id=? AND gateway_payment_id=?
    `).bind(session.id, paymentId).run().catch(() => {})
    throw error
  }
}

async function upsertSubscriptionRecord(db, { id, shopId, ownerUserId, plan, status, currentStart = null, currentEnd = null, now = Date.now() }) {
  await db.prepare(`
    INSERT INTO merchant_subscriptions(id, shop_id, owner_user_id, plan, status, current_start, current_end, created_at, updated_at)
    VALUES(?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      status=excluded.status,
      current_start=COALESCE(excluded.current_start, merchant_subscriptions.current_start),
      current_end=COALESCE(excluded.current_end, merchant_subscriptions.current_end),
      updated_at=excluded.updated_at
  `).bind(id, shopId, ownerUserId, plan, status, currentStart, currentEnd, now, now).run()
}

export async function verifyRazorpayPayment(db, env, {
  sessionTokenRaw, razorpayOrderId, razorpaySubscriptionId, razorpayPaymentId, razorpaySignature, now = Date.now(),
}) {
  if (!razorpayConfigured(env)) return { error: 'payment_gateway_unavailable', status: 503 }
  const session = await getCheckoutPortalSession(db, sessionTokenRaw, now)
  if (!session) return { error: 'checkout_session_not_found', status: 404 }
  if (session.status === 'paid') {
    return {
      status: 200,
      alreadyPaid: true,
      shopId: session.shopId,
      ownerUserId: session.ownerUserId,
      plan: session.plan,
      expiresAt: session.grantedExpiresAt ?? null,
      returnUrl: session.returnUrl,
    }
  }

  const isSubscription = Boolean(session.gatewaySubscriptionId)
  if (isSubscription) {
    if (!razorpaySubscriptionId || session.gatewaySubscriptionId !== razorpaySubscriptionId) {
      return { error: 'subscription_mismatch', status: 400 }
    }
    const sigPayFirst = await hmacSha256Hex(env.RAZORPAY_KEY_SECRET, `${razorpayPaymentId}|${session.gatewaySubscriptionId}`)
    const sigSubFirst = await hmacSha256Hex(env.RAZORPAY_KEY_SECRET, `${session.gatewaySubscriptionId}|${razorpayPaymentId}`)
    const valid = (await equalSecrets(sigPayFirst, String(razorpaySignature ?? '')))
      || (await equalSecrets(sigSubFirst, String(razorpaySignature ?? '')))
    if (!valid) return { error: 'invalid_payment_signature', status: 403 }
  } else {
    if (!session.gatewayOrderId || session.gatewayOrderId !== razorpayOrderId) {
      return { error: 'order_mismatch', status: 400 }
    }
    const expectedSig = await hmacSha256Hex(env.RAZORPAY_KEY_SECRET, `${razorpayOrderId}|${razorpayPaymentId}`)
    if (!(await equalSecrets(expectedSig, String(razorpaySignature ?? '')))) {
      return { error: 'invalid_payment_signature', status: 403 }
    }
  }

  const apiBase = (env.RAZORPAY_API_BASE || 'https://api.razorpay.com').replace(/\/$/, '')
  const authHeader = basicAuthHeader(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET)
  const paymentRes = await fetch(`${apiBase}/v1/payments/${encodeURIComponent(razorpayPaymentId)}`, {
    headers: { Authorization: authHeader },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null)
  const payment = paymentRes ? await paymentRes.json().catch(() => null) : null
  if (!paymentRes?.ok || !payment) {
    return { error: 'payment_verification_failed', status: 502 }
  }
  if ((!isSubscription && payment.order_id !== session.gatewayOrderId) || payment.currency !== 'INR' || payment.amount !== session.amountPaise) {
    return { error: 'payment_amount_mismatch', status: 422 }
  }
  if (payment.notes?.checkoutSessionId && payment.notes.checkoutSessionId !== session.id) {
    return { error: 'payment_session_mismatch', status: 422 }
  }
  if (payment.notes?.shopId && payment.notes.shopId !== session.shopId) {
    return { error: 'payment_shop_mismatch', status: 422 }
  }

  if (isSubscription) {
    const subRes = await fetch(`${apiBase}/v1/subscriptions/${encodeURIComponent(session.gatewaySubscriptionId)}`, {
      headers: { Authorization: authHeader },
      signal: AbortSignal.timeout(8000),
    }).catch(() => null)
    const subData = subRes ? await subRes.json().catch(() => null) : null
    if (!subRes?.ok || !subData?.id || subData.id !== session.gatewaySubscriptionId) {
      return { error: 'subscription_verification_failed', status: 502 }
    }
    if (subData.notes?.shopId && subData.notes.shopId !== session.shopId) {
      return { error: 'payment_shop_mismatch', status: 422 }
    }
    await upsertSubscriptionRecord(db, {
      id: String(subData.id),
      shopId: session.shopId,
      ownerUserId: session.ownerUserId,
      plan: /** @type {'monthly' | 'yearly'} */ (session.plan),
      status: String(subData.status || 'active'),
      currentStart: subData.current_start ? Number(subData.current_start) * 1000 : now,
      currentEnd: subData.current_end ? Number(subData.current_end) * 1000 : null,
      now,
    })
  }

  let capturedPayment = payment
  if (payment.status === 'authorized') {
    const capRes = await fetch(`${apiBase}/v1/payments/${encodeURIComponent(razorpayPaymentId)}/capture`, {
      method: 'POST',
      headers: { Authorization: authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: session.amountPaise, currency: 'INR' }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => null)
    const capBody = capRes ? await capRes.json().catch(() => null) : null
    if (!capRes?.ok || capBody?.status !== 'captured') {
      return { error: 'payment_capture_failed', status: 402 }
    }
    capturedPayment = capBody
  }

  if (capturedPayment.status !== 'captured') {
    return { error: 'payment_not_captured', status: 402 }
  }

  const grantResult = await completeCheckoutGrant(db, session, String(capturedPayment.id), now, env)
  if (!grantResult) return { error: 'checkout_grant_failed', status: 409 }
  return { status: 200, ...grantResult, returnUrl: session.returnUrl }
}

export async function handleRazorpayWebhook(db, env, rawBody, signatureHeader, now = Date.now()) {
  if (!env?.RAZORPAY_WEBHOOK_SECRET) return { error: 'webhook_not_configured', status: 503 }
  if (!signatureHeader || typeof signatureHeader !== 'string') return { error: 'invalid_webhook_signature', status: 401 }
  const expectedSig = await hmacSha256Hex(env.RAZORPAY_WEBHOOK_SECRET, rawBody)
  if (!(await equalSecrets(expectedSig, signatureHeader))) {
    return { error: 'invalid_webhook_signature', status: 401 }
  }

  let event
  try { event = JSON.parse(rawBody) } catch { return { error: 'invalid_webhook_payload', status: 400 } }
  const eventType = String(event?.event ?? '')
  const subEntity = event?.payload?.subscription?.entity
  const payment = event?.payload?.payment?.entity

  if (eventType === 'subscription.halted' || eventType === 'subscription.cancelled' || eventType === 'subscription.paused') {
    if (!subEntity?.id) return { status: 200, ignored: true }
    const nextStatus = eventType.split('.')[1]
    await db.prepare('UPDATE merchant_subscriptions SET status=?, updated_at=? WHERE id=?')
      .bind(nextStatus, now, String(subEntity.id)).run()
    return { status: 200, subscriptionId: String(subEntity.id), statusUpdated: nextStatus }
  }

  if (eventType === 'subscription.activated' || eventType === 'subscription.charged') {
    if (!subEntity?.id) return { status: 200, ignored: true }
    const subId = String(subEntity.id)
    const subRow = await db.prepare('SELECT id, shop_id AS shopId, owner_user_id AS ownerUserId, plan FROM merchant_subscriptions WHERE id=?')
      .bind(subId).first()
    const checkoutRow = await db.prepare(`
      SELECT id, shop_id AS shopId, owner_user_id AS ownerUserId, owner_email AS ownerEmail,
        plan, amount_paise AS amountPaise, duration_days AS durationDays, status, gateway_payment_id AS gatewayPaymentId,
        gateway_subscription_id AS gatewaySubscriptionId, granted_expires_at AS grantedExpiresAt
      FROM merchant_checkout_sessions WHERE gateway_subscription_id=?
    `).bind(subId).first()
    const shopId = subRow?.shopId || checkoutRow?.shopId || (typeof subEntity.notes?.shopId === 'string' ? subEntity.notes.shopId : null)
    const ownerUserId = subRow?.ownerUserId || checkoutRow?.ownerUserId || (typeof subEntity.notes?.ownerUserId === 'string' ? subEntity.notes.ownerUserId : shopId)
    const plan = subRow?.plan || checkoutRow?.plan || subEntity.notes?.plan
    if (!shopId || (plan !== 'monthly' && plan !== 'yearly')) return { status: 200, ignored: true }

    await upsertSubscriptionRecord(db, {
      id: subId,
      shopId,
      ownerUserId,
      plan,
      status: String(subEntity.status || (eventType === 'subscription.activated' ? 'active' : 'active')),
      currentStart: subEntity.current_start ? Number(subEntity.current_start) * 1000 : null,
      currentEnd: subEntity.current_end ? Number(subEntity.current_end) * 1000 : null,
      now,
    })

    if (!payment?.id) return { status: 200, subscriptionId: subId }
    const expectedAmount = listingPlans[plan].pricePaise
    if (payment.currency !== 'INR' || payment.amount !== expectedAmount || payment.status !== 'captured') {
      return { error: 'payment_amount_mismatch', status: 422 }
    }
    const payId = String(payment.id)
    if (checkoutRow && checkoutRow.status === 'pending') {
      const granted = await completeCheckoutGrant(db, checkoutRow, payId, now, env)
      return granted ? { status: 200, ...granted } : { error: 'checkout_grant_failed', status: 409 }
    }
    // Recurring monthly/yearly Autopay renewal charge (subsequent cycles)
    const renewalGrant = await grantPlan(db, shopId, plan, `rzp_${payId}`, now)
    if (renewalGrant) {
      await db.prepare('INSERT INTO audit_logs(shop_id,entity_id,event,detail,created_at) VALUES(?,?,?,?,?)')
        .bind(shopId, subId, 'billing_autopay_charged', `${plan}:${ownerUserId}:${payId}:${listingPlans[plan].days}`, now).run()
      await sendPlanActivationNotifications(db, env, {
        shopId,
        ownerEmail: checkoutRow?.ownerEmail || '',
        ownerUserId,
        plan,
        amountPaise: expectedAmount,
        expiresAt: renewalGrant.expiresAt ?? null,
        paymentId: payId,
        reference: `rzp_${payId}`,
        purchasedAt: now,
        autopay: true,
        kindLabel: 'UPI Autopay Renewal',
      })
    }
    return {
      status: 200,
      alreadyPaid: !renewalGrant,
      shopId,
      ownerUserId,
      plan,
      expiresAt: renewalGrant?.expiresAt ?? null,
    }
  }

  if (eventType !== 'payment.captured' && eventType !== 'order.paid') {
    return { status: 200, ignored: true }
  }

  if (!payment?.id || !payment?.order_id) return { status: 200, ignored: true }

  const session = await db.prepare(`
    SELECT c.id, c.shop_id AS shopId, c.owner_user_id AS ownerUserId, c.owner_email AS ownerEmail,
      c.plan, c.amount_paise AS amountPaise, c.duration_days AS durationDays,
      c.status, c.gateway_order_id AS gatewayOrderId, c.gateway_payment_id AS gatewayPaymentId,
      c.granted_expires_at AS grantedExpiresAt
    FROM merchant_checkout_sessions c
    WHERE c.gateway_order_id = ?
  `).bind(String(payment.order_id)).first()
  if (!session) return { status: 200, ignored: true }

  if (payment.currency !== 'INR' || payment.amount !== session.amountPaise || payment.status !== 'captured') {
    return { error: 'payment_amount_mismatch', status: 422 }
  }
  const result = await completeCheckoutGrant(db, session, String(payment.id), now, env)
  return result ? { status: 200, ...result } : { error: 'checkout_grant_failed', status: 409 }
}

const utrPattern = /^[A-Z0-9_-]{8,40}$/

export async function submitDirectUpiUtr(db, env, { sessionTokenRaw, utr, now = Date.now() }) {
  const upiCfg = directUpiConfig(env)
  if (!upiCfg.enabled) return { error: 'direct_upi_unavailable', status: 503 }

  const session = await getCheckoutPortalSession(db, sessionTokenRaw, now, env)
  if (!session) return { error: 'checkout_session_not_found', status: 404 }
  if (session.status === 'paid') return { error: 'already_paid', status: 409 }
  if (session.expired) return { error: 'checkout_session_expired', status: 410 }

  const cleanUtr = String(utr ?? '').trim().toUpperCase()
  if (!utrPattern.test(cleanUtr)) return { error: 'invalid_utr', status: 400 }

  const [existingUtr, existingForSession] = await Promise.all([
    db.prepare(`
      SELECT id, checkout_session_id AS checkoutSessionId, status, utr, note_ref AS noteRef
      FROM direct_upi_requests WHERE utr = ?
    `).bind(cleanUtr).first(),
    db.prepare(`
      SELECT id, status, utr, note_ref AS noteRef
      FROM direct_upi_requests WHERE checkout_session_id = ?
    `).bind(session.id).first(),
  ])

  if (existingUtr) {
    if (existingUtr.checkoutSessionId === session.id) {
      return {
        status: 200,
        alreadySubmitted: true,
        requestId: existingUtr.id,
        utr: existingUtr.utr,
        noteRef: existingUtr.noteRef,
        requestStatus: existingUtr.status,
      }
    }
    return { error: 'utr_already_used', status: 409 }
  }

  if (existingForSession) {
    if (existingForSession.status === 'approved') return { error: 'already_paid', status: 409 }
    return { error: 'utr_already_submitted', status: 409 }
  }

  const requestId = crypto.randomUUID()
  const noteRef = session.directUpi?.noteRef || ('LC-' + String(session.id).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase())

  try {
    await db.batch([
      db.prepare(`
        INSERT INTO direct_upi_requests(
          id, checkout_session_id, shop_id, owner_user_id, owner_email, plan, amount_paise,
          upi_vpa, utr, note_ref, status, submitted_at
        ) VALUES(?,?,?,?,?,?,?,?,?,?,'submitted',?)
      `).bind(
        requestId, session.id, session.shopId, session.ownerUserId, session.ownerEmail || '',
        session.plan, session.amountPaise, upiCfg.vpa, cleanUtr, noteRef, now,
      ),
      db.prepare('INSERT INTO audit_logs(shop_id,entity_id,event,detail,created_at) VALUES(?,?,?,?,?)')
        .bind(session.shopId, requestId, 'direct_upi_utr_submitted', `${session.plan}:${cleanUtr}:${session.amountPaise}`, now),
    ])
  } catch {
    return { error: 'utr_already_used', status: 409 }
  }

  if (upiCfg.adminEmail) {
    const portalOrigin = (env?.BETTER_AUTH_URL || 'https://lastcart.pages.dev').replace(/\/$/, '')
    const amountText = formatReceiptInr(session.amountPaise)
    const planTitle = planLabelMap[session.plan] || session.plan
    const operatorUrl = `${portalOrigin}/operator`
    const mailText = [
      'New Direct UPI Payment Submitted for LastCart Billing',
      '',
      `Shop: ${session.shopName}${session.shopLocality ? ` (${session.shopLocality})` : ''} [${session.shopId}]`,
      `Owner Email: ${session.ownerEmail || 'N/A'}`,
      `Plan: ${planTitle}`,
      `Amount: ${amountText}`,
      `UPI ID: ${upiCfg.vpa}`,
      `UTR / Reference ID: ${cleanUtr}`,
      `Order Note Ref: ${noteRef}`,
      '',
      `Verify the payment in your bank/UPI app and approve/reject here:`,
      operatorUrl,
    ].join('\n')
    await sendTransactionalEmail(env, {
      to: upiCfg.adminEmail,
      subject: `[LastCart UPI] Verify ${amountText} · ${session.shopName} (UTR ${cleanUtr})`,
      text: mailText,
      senderName: 'LastCart Billing',
      idempotencyKey: `direct-upi-alert-${cleanUtr}`,
    }).catch(() => false)
  }

  return {
    status: 201,
    alreadySubmitted: false,
    requestId,
    utr: cleanUtr,
    noteRef,
    shopId: session.shopId,
    shopName: session.shopName,
    plan: session.plan,
    amountPaise: session.amountPaise,
    requestStatus: 'submitted',
  }
}

export async function listDirectUpiRequests(db) {
  const { results } = await db.prepare(`
    SELECT d.id, d.checkout_session_id AS checkoutSessionId, d.shop_id AS shopId,
      d.owner_user_id AS ownerUserId, d.owner_email AS ownerEmail, d.plan,
      d.amount_paise AS amountPaise, d.upi_vpa AS upiVpa, d.utr, d.note_ref AS noteRef,
      d.status, d.submitted_at AS submittedAt, d.reviewed_at AS reviewedAt,
      s.name AS shopName, s.locality AS shopLocality
    FROM direct_upi_requests d
    JOIN shops s ON s.id = d.shop_id
    WHERE d.status = 'submitted'
    ORDER BY d.submitted_at ASC
    LIMIT 50
  `).all()
  return { items: results ?? [] }
}

export async function reviewDirectUpiRequest(db, env, { requestId, decision, now = Date.now() }) {
  const row = await db.prepare(`
    SELECT id, checkout_session_id AS checkoutSessionId, shop_id AS shopId,
      owner_user_id AS ownerUserId, owner_email AS ownerEmail, plan,
      amount_paise AS amountPaise, utr, note_ref AS noteRef, status
    FROM direct_upi_requests WHERE id = ?
  `).bind(requestId).first()
  if (!row) return { error: 'upi_request_not_found', status: 404 }
  if (row.status !== 'submitted') return { error: 'upi_request_already_reviewed', status: 409 }

  if (decision === 'rejected') {
    const updated = await db.prepare(`
      UPDATE direct_upi_requests SET status='rejected', reviewed_at=?
      WHERE id=? AND status='submitted'
      RETURNING id, status
    `).bind(now, row.id).first()
    if (!updated) return { error: 'upi_request_already_reviewed', status: 409 }
    await db.prepare('INSERT INTO audit_logs(shop_id,entity_id,event,detail,created_at) VALUES(?,?,?,?,?)')
      .bind(row.shopId, row.id, 'direct_upi_rejected', `${row.plan}:${row.utr}`, now).run()
    return {
      status: 200,
      id: row.id,
      decision: 'rejected',
      shopId: row.shopId,
      plan: row.plan,
      utr: row.utr,
    }
  }

  const claimed = await db.prepare(`
    UPDATE direct_upi_requests SET status='approved', reviewed_at=?
    WHERE id=? AND status='submitted'
    RETURNING id
  `).bind(now, row.id).first()
  if (!claimed) return { error: 'upi_request_already_reviewed', status: 409 }

  const reference = `upi_${row.utr}`
  try {
    let granted = await grantPlan(db, row.shopId, row.plan, reference, now)
    if (!granted) {
      const existingEnt = await db.prepare(`
        SELECT reference, shop_id AS shopId, plan, expires_at AS expiresAt
        FROM merchant_entitlements WHERE reference = ?
      `).bind(reference).first()
      if (!existingEnt) {
        await db.prepare("UPDATE direct_upi_requests SET status='submitted', reviewed_at=NULL WHERE id=?")
          .bind(row.id).run().catch(() => {})
        return { error: 'grant_conflict', status: 409 }
      }
      granted = existingEnt
    }

    await db.batch([
      db.prepare(`
        UPDATE merchant_checkout_sessions
        SET status='paid', gateway='direct_upi', gateway_payment_id=?, paid_at=?, granted_expires_at=?
        WHERE id=? AND status IN ('pending','expired')
      `).bind(reference, now, granted.expiresAt ?? null, row.checkoutSessionId),
      db.prepare('INSERT INTO audit_logs(shop_id,entity_id,event,detail,created_at) VALUES(?,?,?,?,?)')
        .bind(row.shopId, row.id, 'direct_upi_approved', `${row.plan}:${row.ownerUserId}:${row.utr}`, now),
    ])

    await sendPlanActivationNotifications(db, env, {
      shopId: row.shopId,
      ownerEmail: row.ownerEmail,
      ownerUserId: row.ownerUserId,
      plan: row.plan,
      amountPaise: row.amountPaise,
      expiresAt: granted.expiresAt ?? null,
      paymentId: row.utr,
      reference,
      purchasedAt: now,
      autopay: false,
      kindLabel: 'Direct UPI Transfer',
    })

    return {
      status: 200,
      id: row.id,
      decision: 'approved',
      shopId: row.shopId,
      plan: row.plan,
      utr: row.utr,
      reference,
      expiresAt: granted.expiresAt ?? null,
    }
  } catch (err) {
    await db.prepare("UPDATE direct_upi_requests SET status='submitted', reviewed_at=NULL WHERE id=?")
      .bind(row.id).run().catch(() => {})
    throw err
  }
}
