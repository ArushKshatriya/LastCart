import { digest, equalSecrets, sessionToken } from './crypto.js'

export const listingPlans = {
  monthly: { pricePaise: 199900, days: 30 },
  yearly: { pricePaise: 1999900, days: 365 },
  item: { pricePaise: 4900, days: null },
}

const day = 86_400_000
const portalTtlMs = 15 * 60_000
const encoder = new TextEncoder()

const toHex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')

async function hmacSha256Hex(secret, payload) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(payload)))
}

function basicAuthHeader(keyId, keySecret) {
  const encoded = btoa(`${keyId}:${keySecret}`)
  return `Basic ${encoded}`
}

export function razorpayConfigured(env) {
  return Boolean(env?.RAZORPAY_KEY_ID && env?.RAZORPAY_KEY_SECRET)
}

export function sanitizeReturnUrl(raw, fallbackOrigin = 'https://lastcart.arush-kshatriya.workers.dev') {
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
  const info = await db.prepare(`
    SELECT
      (SELECT count(*) FROM merchant_listing_usage WHERE kind='free' AND owner_id=coalesce(
        (SELECT owner_id FROM merchant_billing_owners WHERE shop_id=?1),
        (SELECT user_id FROM merchant_applications WHERE shop_id=?1 ORDER BY created_at,id LIMIT 1),
        ?1)) AS freeUsed,
      (SELECT max(expires_at) FROM merchant_entitlements WHERE shop_id=?1 AND expires_at>?2) AS activeUntil,
      (SELECT count(*) FROM merchant_entitlements WHERE shop_id=?1 AND plan='item'
        AND reference NOT IN (SELECT entitlement_ref FROM merchant_listing_usage WHERE entitlement_ref IS NOT NULL)) AS credits
  `).bind(shopId, now).first()
  return {
    plans: listingPlans,
    freeRemaining: Math.max(0, 3 - info.freeUsed),
    activeUntil: info.activeUntil,
    credits: info.credits,
    pro: info.activeUntil != null,
    checkoutAvailable: razorpayConfigured(env),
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

  if (razorpayConfigured(env)) {
    const apiBase = (env.RAZORPAY_API_BASE || 'https://api.razorpay.com').replace(/\/$/, '')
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

  await db.prepare(`
    INSERT INTO merchant_checkout_sessions(
      id, token_hash, shop_id, owner_user_id, owner_email, plan, amount_paise, duration_days,
      status, gateway, gateway_order_id, return_url, created_at, expires_at
    ) VALUES(?,?,?,?,?,?,?,?,'pending',?,?,?,?,?)
  `).bind(
    checkoutId, tokenHash, profile.shopId, profile.ownerUserId, profile.ownerEmail,
    plan, amountPaise, durationDays, gateway, gatewayOrderId, cleanReturnUrl, now, expiresAt,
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
    gatewayConfigured: gateway === 'razorpay',
  }
}

export async function getCheckoutPortalSession(db, token, now = Date.now()) {
  if (!token || typeof token !== 'string' || token.length < 32) return null
  const tokenHash = await digest(token)
  const row = await db.prepare(`
    SELECT c.id, c.shop_id AS shopId, c.owner_user_id AS ownerUserId, c.owner_email AS ownerEmail,
      c.plan, c.amount_paise AS amountPaise, c.duration_days AS durationDays,
      c.status, c.gateway, c.gateway_order_id AS gatewayOrderId, c.gateway_payment_id AS gatewayPaymentId,
      c.granted_expires_at AS grantedExpiresAt, c.return_url AS returnUrl,
      c.created_at AS createdAt, c.expires_at AS expiresAt, c.paid_at AS paidAt,
      s.name AS shopName, s.locality AS shopLocality
    FROM merchant_checkout_sessions c
    JOIN shops s ON s.id = c.shop_id
    WHERE c.token_hash = ?
  `).bind(tokenHash).first()
  if (!row) return null

  const currentExpiryRow = await db.prepare(`
    SELECT max(expires_at) AS activeUntil FROM merchant_entitlements WHERE shop_id=? AND expires_at>?
  `).bind(row.shopId, now).first()
  const currentActiveUntil = currentExpiryRow?.activeUntil ?? null
  const days = listingPlans[row.plan]?.days ?? null
  const projectedActiveUntil = days == null
    ? null
    : Math.max(now, currentActiveUntil ?? 0) + days * day

  return {
    ...row,
    expired: row.status === 'pending' && row.expiresAt <= now,
    currentActiveUntil,
    projectedActiveUntil,
  }
}

async function completeCheckoutGrant(db, session, paymentId, now = Date.now()) {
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

export async function verifyRazorpayPayment(db, env, {
  sessionTokenRaw, razorpayOrderId, razorpayPaymentId, razorpaySignature, now = Date.now(),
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
  if (!session.gatewayOrderId || session.gatewayOrderId !== razorpayOrderId) {
    return { error: 'order_mismatch', status: 400 }
  }

  const expectedSig = await hmacSha256Hex(env.RAZORPAY_KEY_SECRET, `${razorpayOrderId}|${razorpayPaymentId}`)
  if (!(await equalSecrets(expectedSig, String(razorpaySignature ?? '')))) {
    return { error: 'invalid_payment_signature', status: 403 }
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
  if (payment.order_id !== session.gatewayOrderId || payment.currency !== 'INR' || payment.amount !== session.amountPaise) {
    return { error: 'payment_amount_mismatch', status: 422 }
  }
  if (payment.notes?.checkoutSessionId && payment.notes.checkoutSessionId !== session.id) {
    return { error: 'payment_session_mismatch', status: 422 }
  }
  if (payment.notes?.shopId && payment.notes.shopId !== session.shopId) {
    return { error: 'payment_shop_mismatch', status: 422 }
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

  const grantResult = await completeCheckoutGrant(db, session, String(capturedPayment.id), now)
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
  if (eventType !== 'payment.captured' && eventType !== 'order.paid') {
    return { status: 200, ignored: true }
  }

  const payment = event?.payload?.payment?.entity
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
  const result = await completeCheckoutGrant(db, session, String(payment.id), now)
  return result ? { status: 200, ...result } : { error: 'checkout_grant_failed', status: 409 }
}
