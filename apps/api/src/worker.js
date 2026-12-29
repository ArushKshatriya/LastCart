import { allDietaryIds, formatShopAddress, indiaDistrictsByState, indiaStatesAndTerritories, isStrongPassword, parseShopTimings, ratingTagIds } from '@lastcart/shared'
import { sendModerationAlerts } from './report-alerts.js'
import { billingOverview, createBillingPortalHubSession, createCheckoutSession, getBillingPortalHubSession, getBillingReceiptForPortal, getCheckoutPortalSession, grantPlan, handleRazorpayWebhook, listDirectUpiRequests, listingPlans, reviewDirectUpiRequest, selectPlanFromPortalHub, sendPlanActivationNotifications, submitDirectUpiUtr, verifyRazorpayPayment } from './billing.js'
import { renderBillingAccountHubPage, renderBillingPortalPage, renderBillingReceiptPage, renderBillingShopPickerPage, renderPublicBillingLandingPage } from './billing-portal.js'
import { sendTransactionalEmail } from './mail.js'
import { inspectListingSafety } from './listing-safety.js'
import { ogBannerSvg, renderDownloadPage, renderHomePage, renderPrivacyPage, renderTermsPage, robotsTxt, safeExternalHttpsUrl, sitemapXml, termsVersion } from './terms.js'
import { logoUrl } from './brand.js'
import { ogBannerPngBase64 } from './og-banner.js'
import { accountRequestHeaders, authSettings } from './auth-settings.js'
import {
  firebaseChangePassword, firebaseDeleteAccount, firebaseResendVerification, firebaseResetPassword,
  firebaseSession, firebaseSignIn, firebaseSignOut, firebaseSignUp,
} from './firebase-auth.js'
import { verifyApplicationChallenge } from './challenge.js'
import { resetPage, verifiedPage } from './account-page.js'
import { enqueueCravingAlerts, enqueueExpiryReminders, sendPendingDropAlerts, sendPendingPromoAlerts, sendPendingPush, pushToken, triggerHappyHourDrops } from './push.js'
import { parseVoiceWithWorkersAi } from './voice-parse.js'
import { picturePath, readImage, uploadImage, validImageKey } from './images.js'
import { clientAddress, discoveryResponse, limit } from './platform.js'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { getShopSummary, listDeals, listNearbyShops, localities } from './catalog.js'
import { recommendRelatedDeals } from './recommendations.js'
import { digest, equalSecrets, sessionToken, shortCodeHash } from './crypto.js'
import { bulkCloseOutBatches, createBatch, listingSchema, merchantPickups, shopAnalytics, suspendBatch, updateBatch } from './merchant.js'
import { operatorPage } from './operator-page.js'
import { locateShopAddress, lookupIndiaPin, resolveShopLocation } from './shop-address.js'
import { expireOrders, getOrder, placeOrder } from './orders.js'

/** @type {import('hono').Hono<{ Bindings: Record<string, any>, Variables: Record<string, any> }>} */
const app = new Hono()
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/)
const hex = z.string().regex(/^[0-9a-f]{64}$/)
const shortCode = z.string().trim().regex(/^[2-9A-HJ-NP-Z]{6}$/i)
const strongSecret = value => typeof value === 'string' && value.length >= 32
const maxShopsPerAccount = 5

const dietaryTag = z.enum(allDietaryIds)
const dietaryQuerySchema = z.union([
  z.array(dietaryTag).max(allDietaryIds.length),
  z.string().max(200).transform(raw => raw.split(',').map(s => s.trim()).filter(Boolean)).pipe(z.array(dietaryTag).max(allDietaryIds.length)),
]).transform(list => [...new Set(list)]).optional()

const filtersSchema = z.object({
  locality: z.string().trim().min(1).max(80),
  q: z.string().max(100).default(''),
  shopId: id.optional(),
  discounted: z.literal('1').optional(),
  category: z.enum(['Bakery', 'Produce', 'Dairy', 'Pantry', 'Other']).optional(),
  listingKind: z.enum(['item', 'surprise_bag']).optional(),
  dietary: dietaryQuerySchema,
  sort: z.enum(['nearby', 'price', 'discount', 'ending_soon', 'newest']).default('nearby'),
  radius: z.coerce.number().min(0.1).max(100).default(100),
  minDiscount: z.coerce.number().int().min(0).max(100).default(0),
  limit: z.coerce.number().int().min(1).max(50).default(24),
  cursor: z.string().max(150).transform((raw, context) => {
    try { return JSON.parse(raw) } catch {
      context.addIssue({ code: 'custom', message: 'Invalid cursor' })
      return z.NEVER
    }
  }).pipe(z.tuple([z.number(), id])).optional(),
})

const reservationSchema = z.object({
  shopId: id,
  items: z.array(z.object({ batchId: id, quantity: z.number().int().min(1).max(99) })).min(1).max(20),
}).refine(data => new Set(data.items.map(item => item.batchId)).size === data.items.length)

const fail = (c, status, error) => c.json({ error }, status)
const bearer = c => (c.req.header('Authorization') ?? '').match(/^Bearer ([^ ]{1,256})$/i)?.[1] ?? ''
const json = async (c, schema) => schema.safeParse(await c.req.json().catch(() => null))
const safeJsonParse = raw => { try { return JSON.parse(raw) } catch { return null } }
const db = c => c.env.DB

const smallBody = bodyLimit({ maxSize: 8192, onError: c => fail(c, 413, 'request_too_large') })
const webhookBody = bodyLimit({ maxSize: 65536, onError: c => fail(c, 413, 'request_too_large') })
const imageBody = bodyLimit({ maxSize: 2_000_000, onError: c => fail(c, 413, 'request_too_large') })
const mediaBody = bodyLimit({ maxSize: 4_194_304, onError: c => fail(c, 413, 'request_too_large') })
app.use('*', async (c, next) => {
  if (c.req.path === '/v1/webhooks/razorpay') return webhookBody(c, next)
  if (c.req.path === '/v1/merchant/voice-parse') return mediaBody(c, next)
  if (c.req.method === 'PUT' && c.req.path.endsWith('/image') && (c.req.header('Authorization') || c.req.header('Cookie'))) {
    return next()
  }
  return smallBody(c, next)
})
app.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store')
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('X-Frame-Options', 'DENY')
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  c.header('Cross-Origin-Resource-Policy', 'same-origin')
  c.header('Cross-Origin-Opener-Policy', 'same-origin')
  c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
  if (c.req.url.startsWith('https://')) {
    c.header('Strict-Transport-Security', 'max-age=63072000; includeSubDomains')
  }
  await next()
})
app.onError((_error, c) => {
  console.error(JSON.stringify({ event: 'api_failure', method: c.req.method, trace: c.req.header('CF-Ray') }))
  return fail(c, 500, 'internal_error')
})
app.notFound(c => fail(c, 404, 'not_found'))
let authModule
async function authFor(env) {
  if (!authSettings(env).accounts) return null
  authModule ??= import('./auth.js')
  return (await authModule).makeAuth(env)
}
async function accountSession(c) {
  const token = bearer(c)
  if (c.env.FIREBASE_WEB_API_KEY && token.startsWith('fb_')) {
    return firebaseSession(db(c), token)
  }
  const headers = accountRequestHeaders(c.req.raw, authSettings(c.env).origin)
  if (!headers) return null
  const auth = await authFor(c.env)
  const account = await auth?.api.getSession({ headers })
  if (!account?.user.emailVerified) return null
  const userId = 'auth_' + account.user.id
  await db(c).prepare('INSERT INTO users VALUES(?,?) ON CONFLICT(id) DO NOTHING').bind(userId, Date.now()).run()
  return { id: userId, authUserId: account.user.id, email: account.user.email, name: account.user.name }
}

/** @param {any} c @param {{ status: number, body: unknown, token?: string }} res */
const reply = (c, res) => {
  if (res.token) c.header('set-auth-token', res.token)
  return c.json(res.body, /** @type {import('hono/utils/http-status').ContentfulStatusCode} */ (res.status))
}

app.use('/v1/auth/firebase/*', async (c, next) => {
  const limited = await limit(c, 'AUTH_LIMIT', clientAddress(c))
  if (limited) return limited
  if (!c.env.FIREBASE_WEB_API_KEY) return fail(c, 503, 'accounts_not_configured')
  await next()
})
app.post('/v1/auth/firebase/sign-up', async c => {
  const input = await json(c, z.object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(128),
    name: z.string().trim().min(2).max(80),
  }))
  if (!input.success) {
    const field = input.error.issues[0]?.path[0]
    return fail(c, 400, field === 'password' ? 'PASSWORD_TOO_SHORT' : field === 'name' ? 'invalid_name' : 'invalid_email')
  }
  if (!isStrongPassword(input.data.password)) {
    return fail(c, 400, input.data.password.length < 8 ? 'PASSWORD_TOO_SHORT' : 'PASSWORD_TOO_WEAK')
  }
  return reply(c, await firebaseSignUp(db(c), c.env, input.data))
})
app.post('/v1/auth/firebase/sign-in', async c => {
  const input = await json(c, z.object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(128),
  }))
  if (!input.success) return fail(c, 400, 'INVALID_EMAIL_OR_PASSWORD')
  return reply(c, await firebaseSignIn(db(c), c.env, input.data))
})
app.post('/v1/auth/firebase/resend-verification', async c => {
  const input = await json(c, z.object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(128),
  }))
  if (!input.success) return fail(c, 400, 'INVALID_EMAIL_OR_PASSWORD')
  return reply(c, await firebaseResendVerification(db(c), c.env, input.data))
})
app.post('/v1/auth/firebase/reset-password', async c => {
  const input = await json(c, z.object({ email: z.string().trim().email().max(254) }))
  if (!input.success) return fail(c, 400, 'invalid_email')
  return reply(c, await firebaseResetPassword(db(c), c.env, input.data))
})
app.post('/v1/auth/firebase/sign-out', async c => reply(c, await firebaseSignOut(db(c), bearer(c))))
app.post('/v1/auth/firebase/change-password', async c => {
  const account = await accountSession(c)
  if (!account) return fail(c, 401, 'sign_in_required')
  const input = await json(c, z.object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(1).max(128),
  }))
  if (!input.success) return fail(c, 400, 'password_required')
  if (!isStrongPassword(input.data.newPassword)) {
    return fail(c, 400, input.data.newPassword.length < 8 ? 'PASSWORD_TOO_SHORT' : 'PASSWORD_TOO_WEAK')
  }
  return reply(c, await firebaseChangePassword(db(c), c.env, account, {
    ...input.data,
    currentToken: bearer(c),
  }))
})
app.post('/v1/auth/firebase/delete-user', async c => {
  const account = await accountSession(c)
  if (!account) return fail(c, 401, 'sign_in_required')
  const input = await json(c, z.object({ password: z.string().min(1).max(128) }))
  if (!input.success) return fail(c, 400, 'password_required')
  return reply(c, await firebaseDeleteAccount(db(c), c.env, account, input.data.password))
})
app.on(['GET', 'POST'], '/api/auth/*', async c => {
  const limited = await limit(c, 'AUTH_LIMIT', clientAddress(c))
  if (limited) return limited
  if (c.req.method === 'POST' && (
    c.req.path === '/api/auth/sign-up/email'
    || c.req.path === '/api/auth/change-password'
    || c.req.path === '/api/auth/reset-password'
  )) {
    const body = await c.req.raw.clone().json().catch(() => null)
    const candidate = c.req.path === '/api/auth/sign-up/email' ? body?.password : body?.newPassword
    if (typeof candidate !== 'string' || !isStrongPassword(candidate)) {
      const code = typeof candidate !== 'string' || candidate.length < 8 ? 'PASSWORD_TOO_SHORT' : 'PASSWORD_TOO_WEAK'
      return c.json({
        error: code,
        code,
        message: 'Use at least 8 characters with 1 uppercase letter, 1 lowercase letter, and 1 special character.',
      }, 400)
    }
  }
  if (c.req.path === '/api/auth/delete-user' && c.req.method === 'POST') {
    const input = z.object({ password: z.string().min(1).max(128) }).safeParse(
      await c.req.raw.clone().json().catch(() => null)
    )
    if (!input.success) return fail(c, 400, 'password_required')
  }
  const auth = await authFor(c.env)
  if (!auth) return fail(c, 503, 'accounts_not_configured')
  let request = c.req.raw
  if (request.headers.has('Authorization') && request.headers.has('Cookie')) {
    const headers = new Headers(request.headers)
    headers.delete('Cookie')
    request = new Request(request, { headers })
  }
  return auth.handler(request)
})
app.get('/account/reset', c => {
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Content-Security-Policy', "default-src 'none'; img-src data:; connect-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'")
  return c.html(resetPage)
})
app.get('/account/verified', c => {
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Content-Security-Policy', "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'")
  return c.html(verifiedPage)
})
app.get('/v1/capabilities', c => {
  const { accounts, email, firebaseEmail, google } = authSettings(c.env)
  return c.json({
    accounts, emailAuth: email, firebaseEmailAuth: firebaseEmail, googleAuth: google,
    push: c.env.ENABLE_PUSH === '1',
    reservations: c.env.ALLOW_TEST_RESERVATIONS === '1',
    images: true,
    merchantChallengeSiteKey: c.env.TURNSTILE_SECRET_KEY ? c.env.TURNSTILE_SITE_KEY ?? null : null,
  })
})

const canonicalOrigin = c => (c.env.BETTER_AUTH_URL || 'https://lastcart.pages.dev').replace(/\/$/, '')
const isWorkersHost = c => {
  try { return new URL(c.req.url).hostname.endsWith('.workers.dev') } catch { return false }
}
function applySeoHeaders(c, allowIndex = true, cachePublic = false) {
  const indexable = allowIndex && !isWorkersHost(c)
  c.header('X-Robots-Tag', indexable ? 'index, follow, max-image-preview:large' : 'noindex, nofollow')
  if (cachePublic && indexable) c.header('Cache-Control', 'public, max-age=300')
}
const brandIconBytes = (() => {
  const b64 = String(logoUrl || '').split(',')[1] || ''
  return Uint8Array.from(atob(b64), ch => ch.charCodeAt(0))
})()
const ogBannerPngBytes = Uint8Array.from(atob(ogBannerPngBase64), ch => ch.charCodeAt(0))

app.get('/robots.txt', c => {
  c.header('Content-Type', 'text/plain; charset=utf-8')
  c.header('Cache-Control', 'public, max-age=3600')
  return c.text(robotsTxt({ origin: canonicalOrigin(c), disallowAll: isWorkersHost(c) }))
})
app.get('/sitemap.xml', c => {
  if (isWorkersHost(c)) c.header('X-Robots-Tag', 'noindex, nofollow')
  c.header('Content-Type', 'application/xml; charset=utf-8')
  c.header('Cache-Control', 'public, max-age=300')
  c.header('Cross-Origin-Resource-Policy', 'cross-origin')
  return c.body(sitemapXml(canonicalOrigin(c)))
})
app.get('/brand-icon.png', c => {
  c.header('Content-Type', 'image/png')
  c.header('Cache-Control', 'public, max-age=86400')
  c.header('Cross-Origin-Resource-Policy', 'cross-origin')
  return c.body(brandIconBytes)
})
app.get('/og-banner.png', c => {
  c.header('Content-Type', 'image/png')
  c.header('Cache-Control', 'public, max-age=86400')
  c.header('Cross-Origin-Resource-Policy', 'cross-origin')
  return c.body(ogBannerPngBytes)
})
app.get('/og-banner.svg', c => {
  c.header('Content-Type', 'image/svg+xml; charset=utf-8')
  c.header('Cache-Control', 'public, max-age=86400')
  c.header('Cross-Origin-Resource-Policy', 'cross-origin')
  return c.body(ogBannerSvg)
})
app.get('/googlebeb8a1d2e0755f74.html', c => {
  c.header('Content-Type', 'text/html; charset=utf-8')
  return c.body('google-site-verification: googlebeb8a1d2e0755f74.html')
})

app.get('/', c => {
  applySeoHeaders(c, true, true)
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; font-src https://fonts.gstatic.com; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; base-uri 'none'; frame-ancestors 'none'")
  return c.html(renderHomePage({ origin: canonicalOrigin(c), env: c.env }))
})
app.get('/terms', c => {
  applySeoHeaders(c, true, true)
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'")
  return c.html(renderTermsPage({ origin: canonicalOrigin(c), env: c.env }))
})
app.get('/privacy', c => {
  applySeoHeaders(c, true, true)
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'")
  return c.html(renderPrivacyPage({ origin: canonicalOrigin(c), env: c.env }))
})
app.get('/download', c => {
  applySeoHeaders(c, true, true)
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; font-src https://fonts.gstatic.com; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; base-uri 'none'; frame-ancestors 'none'")
  return c.html(renderDownloadPage({ platform: c.req.query('platform') || '', origin: canonicalOrigin(c), env: c.env }))
})
app.get('/install', c => c.redirect('/download', 302))
app.get('/download/android', c => {
  const target = safeExternalHttpsUrl(c.env.ANDROID_STORE_URL) || safeExternalHttpsUrl(c.env.ANDROID_APK_URL)
  if (target) return c.redirect(target, 302)
  applySeoHeaders(c, true, false)
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; font-src https://fonts.gstatic.com; style-src 'unsafe-inline' https://fonts.googleapis.com; base-uri 'none'; frame-ancestors 'none'")
  return c.html(renderDownloadPage({ platform: 'android', origin: canonicalOrigin(c), env: c.env }))
})
app.get('/download/ios', c => {
  const target = safeExternalHttpsUrl(c.env.IOS_STORE_URL)
  if (target) return c.redirect(target, 302)
  applySeoHeaders(c, true, false)
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; font-src https://fonts.gstatic.com; style-src 'unsafe-inline' https://fonts.googleapis.com; base-uri 'none'; frame-ancestors 'none'")
  return c.html(renderDownloadPage({ platform: 'ios', origin: canonicalOrigin(c), env: c.env }))
})
app.get('/v1/app/version', c => {
  const origin = (c.env.BETTER_AUTH_URL || new URL(c.req.url).origin).replace(/\/$/, '')
  return c.json({
    packageName: 'com.lastcart.mobile',
    latestVersion: String(c.env.LATEST_APP_VERSION || '1.0.0').trim() || '1.0.0',
    minVersion: String(c.env.MIN_APP_VERSION || '1.0.0').trim() || '1.0.0',
    androidStoreUrl: safeExternalHttpsUrl(c.env.ANDROID_STORE_URL),
    androidApkUrl: safeExternalHttpsUrl(c.env.ANDROID_APK_URL),
    iosStoreUrl: safeExternalHttpsUrl(c.env.IOS_STORE_URL),
    downloadPageUrl: `${origin}/download`,
  })
})
app.get('/deal/:id', async c => {
  const batchId = id.safeParse(c.req.param('id'))
  if (!batchId.success) return fail(c, 404, 'deal_not_found')
  const row = await db(c).prepare(`
    SELECT b.id, p.name, p.category, b.price_paise AS pricePaise, b.original_paise AS originalPaise,
      b.stock, s.name AS shopName, s.locality
    FROM batches b JOIN products p ON p.id=b.product_id JOIN shops s ON s.id=b.shop_id
    WHERE b.id=? AND s.verified=1 AND b.suspended=0 AND b.moderation_status='approved'
  `).bind(batchId.data).first()
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const inr = p => '₹' + (Number(p || 0) / 100).toFixed(p % 100 ? 2 : 0)
  c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'")
  if (!row) {
    return c.html('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Deal Ended — LastCart</title><style>body{background:#090b08;color:#f2f1e8;font:16px system-ui;max-width:30rem;margin:3rem auto;padding:1.25rem}a{display:inline-block;margin-top:1rem;padding:.85rem 1.25rem;border-radius:12px;background:#c8e337;color:#080908;font-weight:800;text-decoration:none}</style><h1>Deal no longer available</h1><p>Open LastCart to browse fresh nearby offers.</p><a href="lastcart://">Open LastCart</a>', 404)
  }
  const disc = row.originalPaise > 0 ? Math.floor(100 * (row.originalPaise - row.pricePaise) / row.originalPaise) : 0
  return c.html(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(row.name)} — LastCart</title>
<style>body{background:#090b08;color:#f2f1e8;font:16px system-ui;max-width:32rem;margin:2.5rem auto;padding:1.25rem}.card{background:#141711;border-radius:18px;padding:1.25rem;display:grid;gap:.8rem}.tag{display:inline-block;width:fit-content;padding:.3rem .65rem;border-radius:999px;background:#c8e337;color:#080908;font-size:.78rem;font-weight:800}h1{margin:0;font-size:1.6rem}p{margin:0;color:#aaae9f}.price{font-size:2rem;font-weight:800;color:#c8e337}a{display:block;text-align:center;margin-top:.5rem;padding:.95rem;border-radius:12px;background:#c8e337;color:#080908;font-weight:800;text-decoration:none}</style>
<div class="card"><span class="tag">${disc}% OFF · ${row.stock} LEFT</span><h1>${esc(row.name)}</h1><p>${esc(row.shopName)} · ${esc(row.locality)}</p><div class="price">${esc(inr(row.pricePaise))} <span style="font-size:1rem;color:#aaae9f;text-decoration:line-through">${esc(inr(row.originalPaise))}</span></div><a href="lastcart://deal/${esc(row.id)}">Open in LastCart App</a></div>`)
})
function billingSecurityHeaders(c) {
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Cache-Control', 'no-store')
  c.header(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'unsafe-inline' https://checkout.razorpay.com; frame-src https://api.razorpay.com https://checkout.razorpay.com; connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com; img-src 'self' data: https://cdn.razorpay.com; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
  )
}
app.get('/billing', async c => {
  const sessionToken = c.req.query('session')
  const portalToken = c.req.query('portal')
  billingSecurityHeaders(c)
  if (sessionToken) {
    const session = await getCheckoutPortalSession(db(c), sessionToken, Date.now(), c.env)
    return c.html(renderBillingPortalPage({
      session,
      portalToken: sessionToken,
      razorpayKeyId: c.env.RAZORPAY_KEY_ID || '',
    }), session ? 200 : 404)
  }
  if (portalToken) {
    const portal = await getBillingPortalHubSession(db(c), c.env, portalToken)
    return c.html(renderBillingAccountHubPage({
      portal,
      portalToken,
      razorpayKeyId: c.env.RAZORPAY_KEY_ID || '',
      billingPlans: listingPlans,
    }), !portal ? 404 : (portal.expired ? 410 : 200))
  }
  const settings = authSettings(c.env)
  return c.html(renderPublicBillingLandingPage({
    billingPlans: listingPlans,
    emailEnabled: settings.email,
    googleEnabled: settings.google,
    authError: c.req.query('auth_error') || '',
  }))
})
async function openBillingPortalsForUser(c, user) {
  const { results } = await db(c).prepare(`
    SELECT m.shop_id AS shopId, s.name, s.locality
    FROM merchant_memberships m
    JOIN shops s ON s.id = m.shop_id
    WHERE m.user_id = ? AND m.enabled = 1 AND s.verified = 1
    ORDER BY s.name ASC
  `).bind(user.id).all()
  const shops = results ?? []
  if (!shops.length) return []
  const portalOrigin = (c.env.BETTER_AUTH_URL || new URL(c.req.url).origin).replace(/\/$/, '')
  return Promise.all(shops.map(async s => {
    const portal = await createBillingPortalHubSession(db(c), {
      shopId: s.shopId,
      account: user,
      portalOrigin,
      returnUrl: undefined,
    })
    return portal?.portalUrl ? { shopId: s.shopId, name: s.name, locality: s.locality, portalUrl: portal.portalUrl } : null
  })).then(list => list.filter(Boolean))
}
app.post('/billing/auth/sign-in', async c => {
  const limited = await limit(c, 'AUTH_LIMIT', `billing-auth:${clientAddress(c)}`)
  if (limited) return limited
  const input = await json(c, z.object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(128),
  }))
  if (!input.success) return fail(c, 400, 'INVALID_EMAIL_OR_PASSWORD')
  let user = null
  if (c.env.FIREBASE_WEB_API_KEY) {
    const fb = await firebaseSignIn(db(c), c.env, input.data)
    if (fb.status !== 200 || !fb.body?.user?.id) {
      return c.json(fb.body, /** @type {import('hono/utils/http-status').ContentfulStatusCode} */ (fb.status))
    }
    user = { id: `auth_${fb.body.user.id}`, authUserId: fb.body.user.id, email: fb.body.user.email, name: fb.body.user.name }
  } else {
    const auth = await authFor(c.env)
    if (!auth) return fail(c, 503, 'accounts_not_configured')
    const signed = await auth.api.signInEmail({ body: input.data, headers: c.req.raw.headers }).catch(() => null)
    if (!signed?.user?.id || !signed.user.emailVerified) return fail(c, 401, 'INVALID_EMAIL_OR_PASSWORD')
    user = { id: `auth_${signed.user.id}`, authUserId: signed.user.id, email: signed.user.email, name: signed.user.name }
  }
  const portals = await openBillingPortalsForUser(c, user)
  if (!portals.length) return fail(c, 404, 'no_verified_shop')
  return c.json({ portalUrl: portals[0].portalUrl, shops: portals })
})
app.get('/billing/callback', async c => {
  billingSecurityHeaders(c)
  const auth = await authFor(c.env)
  const session = await auth?.api.getSession({ headers: c.req.raw.headers }).catch(() => null)
  if (!session?.user?.id || !session.user.emailVerified) {
    return c.redirect('/billing?auth_error=sign_in_failed')
  }
  const user = { id: `auth_${session.user.id}`, authUserId: session.user.id, email: session.user.email, name: session.user.name }
  const portals = await openBillingPortalsForUser(c, user)
  if (portals.length === 1) return c.redirect(portals[0].portalUrl)
  return c.html(renderBillingShopPickerPage({ ownerEmail: user.email, shops: portals }))
})
app.get('/billing/portal', async c => {
  const portalToken = c.req.query('portal')
  billingSecurityHeaders(c)
  if (portalToken) {
    const portal = await getBillingPortalHubSession(db(c), c.env, portalToken)
    return c.html(renderBillingAccountHubPage({
      portal,
      portalToken,
      razorpayKeyId: c.env.RAZORPAY_KEY_ID || '',
      billingPlans: listingPlans,
    }), !portal ? 404 : (portal.expired ? 410 : 200))
  }
  const token = c.req.query('session')
  const session = await getCheckoutPortalSession(db(c), token, Date.now(), c.env)
  return c.html(renderBillingPortalPage({
    session,
    portalToken: token || '',
    razorpayKeyId: c.env.RAZORPAY_KEY_ID || '',
  }), session ? 200 : 404)
})
app.get('/billing/receipt', async c => {
  const portalToken = c.req.query('portal') || ''
  const ref = c.req.query('ref') || ''
  const download = c.req.query('download') === '1'
  billingSecurityHeaders(c)
  const result = await getBillingReceiptForPortal(db(c), c.env, { portalTokenRaw: portalToken, reference: ref })
  if (result.status !== 200) {
    return c.html(
      renderBillingReceiptPage({ portal: result.portal ?? null, receipt: null, portalToken }),
      result.status === 410 ? 410 : 404,
    )
  }
  if (download) {
    const safeName = ref.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'receipt'
    c.header('Content-Disposition', `attachment; filename="LastCart-Receipt-${safeName}.html"`)
  }
  return c.html(renderBillingReceiptPage({ portal: result.portal, receipt: result.receipt, portalToken }), 200)
})
app.post('/billing/portal/checkout', async c => {
  const capped = await limit(c, 'MERCHANT_LIMIT', `billing-portal-checkout:${clientAddress(c)}`)
  if (capped) return capped
  const input = await json(c, z.object({
    portalToken: z.string().min(32).max(128),
    plan: z.enum(['monthly', 'yearly', 'item']),
  }))
  if (!input.success) return fail(c, 400, 'invalid_portal_checkout')
  const portalOrigin = (c.env.BETTER_AUTH_URL || new URL(c.req.url).origin).replace(/\/$/, '')
  const result = await selectPlanFromPortalHub(db(c), c.env, {
    portalTokenRaw: input.data.portalToken,
    plan: input.data.plan,
    portalOrigin,
  })
  if (result.error) return fail(c, result.status, result.error)
  return c.json(result, 201)
})
app.post('/billing/verify', async c => {
  const capped = await limit(c, 'MERCHANT_LIMIT', `billing-verify:${clientAddress(c)}`)
  if (capped) return capped
  const input = await json(c, z.object({
    sessionToken: z.string().min(32).max(128),
    razorpay_order_id: z.string().min(4).max(100).optional(),
    razorpay_subscription_id: z.string().min(4).max(100).optional(),
    razorpay_payment_id: z.string().min(4).max(100),
    razorpay_signature: z.string().min(16).max(200),
  }).refine(data => Boolean(data.razorpay_order_id || data.razorpay_subscription_id)))
  if (!input.success) return fail(c, 400, 'invalid_payment_verification')
  const result = await verifyRazorpayPayment(db(c), c.env, {
    sessionTokenRaw: input.data.sessionToken,
    razorpayOrderId: input.data.razorpay_order_id,
    razorpaySubscriptionId: input.data.razorpay_subscription_id,
    razorpayPaymentId: input.data.razorpay_payment_id,
    razorpaySignature: input.data.razorpay_signature,
  })
  if (result.error) return fail(c, result.status, result.error)
  return c.json(result)
})
app.post('/billing/direct-upi/submit', async c => {
  const capped = await limit(c, 'MERCHANT_LIMIT', `billing-upi-submit:${clientAddress(c)}`)
  if (capped) return capped
  const input = await json(c, z.object({
    sessionToken: z.string().min(32).max(128),
    utr: z.string().trim().min(8).max(40),
  }))
  if (!input.success) return fail(c, 400, 'invalid_utr_submission')
  const result = await submitDirectUpiUtr(db(c), c.env, {
    sessionTokenRaw: input.data.sessionToken,
    utr: input.data.utr,
  })
  if (result.error) return fail(c, result.status, result.error)
  return c.json(result, result.alreadySubmitted ? 200 : 201)
})
app.post('/v1/webhooks/razorpay', async c => {
  const rawBody = await c.req.text().catch(() => '')
  const signature = c.req.header('X-Razorpay-Signature') || ''
  const result = await handleRazorpayWebhook(db(c), c.env, rawBody, signature)
  if (result.error) return fail(c, result.status, result.error)
  return c.json(result)
})
app.get('/health', c => c.json({ ok: true }))
app.get('/operator', c => {
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Content-Security-Policy', "default-src 'none'; img-src data: blob:; base-uri 'none'; frame-ancestors 'none'; connect-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'")
  return c.html(operatorPage)
})

app.get('/v1/deals', async c => {
  const capped = await limit(c, 'MERCHANT_LIMIT', `discover:${clientAddress(c)}`)
  if (capped) return capped
  const filters = filtersSchema.safeParse(c.req.query())
  if (!filters.success) return fail(c, 400, 'invalid_filters')
  return discoveryResponse(c, filters.data, () => listDeals(db(c), filters.data))
})

const nearbySchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  radius: z.number().min(0.1).max(25),
})

const nearbyDealsSchema = filtersSchema.omit({ locality: true }).extend({
  locality: z.string().trim().min(1).max(80).default('Thane West'),
  latitude: nearbySchema.shape.latitude,
  longitude: nearbySchema.shape.longitude,
  radius: nearbySchema.shape.radius,
})

app.get('/v1/deals/:id/related', async c => {
  const capped = await limit(c, 'MERCHANT_LIMIT', `discover:${clientAddress(c)}`)
  if (capped) return capped
  const batchId = id.safeParse(c.req.param('id'))
  if (!batchId.success) return fail(c, 404, 'deal_not_found')
  const result = await recommendRelatedDeals(db(c), c.env, batchId.data)
  return result ? c.json(result) : fail(c, 404, 'deal_not_found')
})

app.post('/v1/deals/nearby', async c => {
  const capped = await limit(c, 'MERCHANT_LIMIT', `discover:${clientAddress(c)}`)
  if (capped) return capped
  const input = await json(c, nearbyDealsSchema)
  if (!input.success) return fail(c, 400, 'invalid_filters')
  const { latitude, longitude, ...filters } = input.data
  return c.json(await listDeals(db(c), { ...filters, center: [latitude, longitude] }))
})

app.post('/v1/deals/saved', async c => {
  const capped = await limit(c, 'MERCHANT_LIMIT', `discover:${clientAddress(c)}`)
  if (capped) return capped
  const input = await json(c, z.object({ ids: z.array(id).min(1).max(50) }))
  if (!input.success) return fail(c, 400, 'invalid_deal_ids')
  return c.json(await listDeals(db(c), {
    ids: input.data.ids, locality: localities[0], sort: 'nearby', q: '', radius: 20050, minDiscount: 0, limit: 50,
  }))
})

app.post('/v1/shops/nearby', async c => {
  const capped = await limit(c, 'MERCHANT_LIMIT', `discover:${clientAddress(c)}`)
  if (capped) return capped
  const input = await json(c, nearbySchema)
  if (!input.success) return fail(c, 400, 'invalid_location')
  return c.json(await listNearbyShops(db(c), input.data))
})

app.get('/v1/shops/:id', async c => {
  const capped = await limit(c, 'MERCHANT_LIMIT', `discover:${clientAddress(c)}`)
  if (capped) return capped
  const shopId = id.safeParse(c.req.param('id'))
  if (!shopId.success) return fail(c, 404, 'shop_not_found')
  const shop = await getShopSummary(db(c), shopId.data)
  return shop ? c.json(shop) : fail(c, 404, 'shop_not_found')
})

app.post('/v1/sessions/guest', async c => {
  const capped = await limit(c, 'SIGNUP_LIMIT', clientAddress(c))
  if (capped) return capped
  const token = sessionToken()
  const user = crypto.randomUUID()
  const now = Date.now()
  const expiresAt = now + 30 * 86_400_000
  await db(c).batch([
    db(c).prepare('INSERT INTO users VALUES(?,?)').bind(user, now),
    db(c).prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await digest(token), user, expiresAt),
  ])
  return c.json({ token, expiresAt }, 201)
})

async function customer(c, next) {
  const token = hex.safeParse(bearer(c))
  const guest = token.success && await db(c).prepare('SELECT user_id FROM sessions WHERE token_hash=? AND expires_at>?')
    .bind(await digest(token.data), Date.now()).first()
  const account = guest ? null : await accountSession(c)
  const userId = guest?.user_id ?? account?.id
  if (!userId) return fail(c, 401, 'sign_in_required')
  c.set('user', userId)
  c.set('account', account)
  await next()
}

app.on('POST', '/v1/reservations', async (c, next) => {
  if (c.env.ALLOW_TEST_RESERVATIONS !== '1') return fail(c, 403, 'unpaid_reservations_disabled')
  await next()
})

app.use('/v1/reservations', async (c, next) => {
  if (!strongSecret(c.env.PICKUP_SECRET)) return fail(c, 503, 'pickup_not_configured')
  await next()
})
app.use('/v1/reservations/*', async (c, next) => {
  if (!strongSecret(c.env.PICKUP_SECRET)) return fail(c, 503, 'pickup_not_configured')
  await next()
})

app.use('/v1/reservations', customer)
app.use('/v1/reservations/*', customer)
app.post('/v1/reservations', async c => {
  const capped = await limit(c, 'BOOKING_LIMIT', c.get('user'))
  if (capped) return capped
  const request = await json(c, reservationSchema)
  const key = id.safeParse(c.req.header('Idempotency-Key'))
  if (!request.success || !key.success) return fail(c, 400, 'invalid_reservation')
  const result = await placeOrder(db(c), c.get('user'), key.data, request.data, c.env.PICKUP_SECRET)
  return c.json(result.body, /** @type {import('hono/utils/http-status').ContentfulStatusCode} */ (result.status))
})

app.get('/v1/reservations', async c => {
  const { results } = await db(c).prepare('SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 30')
    .bind(c.get('user')).all()
  return c.json({ items: await Promise.all(results.map(row => getOrder(db(c), row, c.env.PICKUP_SECRET))) })
})

app.get('/v1/reservations/:id', async c => {
  const orderId = id.safeParse(c.req.param('id'))
  if (!orderId.success) return fail(c, 404, 'reservation_not_found')
  const row = await db(c).prepare('SELECT * FROM orders WHERE id=? AND user_id=?')
    .bind(orderId.data, c.get('user')).first()
  if (!row) return fail(c, 404, 'reservation_not_found')
  return c.json(await getOrder(db(c), row, c.env.PICKUP_SECRET))
})

app.post('/v1/reservations/:id/cancel', async c => {
  const orderId = id.safeParse(c.req.param('id'))
  if (!orderId.success) return fail(c, 404, 'reservation_not_found')
  const params = [orderId.data, c.get('user')]
  const now = Date.now()
  const row = await db(c).prepare(`
    UPDATE orders SET status=CASE WHEN expires_at<=? THEN 'expired' ELSE 'cancelled' END
    WHERE id=? AND user_id=? AND status='reserved' RETURNING *
  `).bind(now, ...params).first() ?? await db(c).prepare('SELECT * FROM orders WHERE id=? AND user_id=?').bind(...params).first()
  if (!row) return fail(c, 404, 'reservation_not_found')
  if (row.status === 'collected') return fail(c, 409, 'already_collected')
  return c.json(await getOrder(db(c), row, c.env.PICKUP_SECRET, now))
})

app.post('/v1/reservations/:id/rating', async c => {
  const orderId = id.safeParse(c.req.param('id'))
  if (!orderId.success) return fail(c, 404, 'reservation_not_found')
  const input = await json(c, z.object({
    thumb: z.enum(['up', 'down']),
    tags: z.array(z.enum(ratingTagIds)).max(ratingTagIds.length).default([]).transform(list => [...new Set(list)]),
  }))
  if (!input.success) return fail(c, 400, 'invalid_rating')
  const order = await db(c).prepare('SELECT id, shop_id, status FROM orders WHERE id=? AND user_id=?')
    .bind(orderId.data, c.get('user')).first()
  if (!order) return fail(c, 404, 'reservation_not_found')
  if (order.status !== 'collected') return fail(c, 409, 'order_not_collected')
  const now = Date.now()
  const inserted = await db(c).prepare(`
    INSERT INTO order_ratings(order_id, user_id, shop_id, thumb, tags_json, created_at)
    VALUES(?,?,?,?,?,?)
    ON CONFLICT(order_id) DO NOTHING
    RETURNING thumb, tags_json AS tagsJson, created_at AS createdAt
  `).bind(order.id, c.get('user'), order.shop_id, input.data.thumb, JSON.stringify(input.data.tags), now).first()
  if (!inserted) return fail(c, 409, 'already_rated')
  return c.json({ thumb: inserted.thumb, tags: input.data.tags, createdAt: inserted.createdAt }, 201)
})

app.use('/v1/customer/*', customer)
app.get('/v1/customer/preferences', async c => {
  const row = await db(c).prepare('SELECT pickup_updates, drop_alerts FROM notification_preferences WHERE user_id=?')
    .bind(c.get('user')).first()
  return c.json({
    pickupUpdates: row ? Boolean(row.pickup_updates) : true,
    dropAlerts: row ? Boolean(row.drop_alerts) : true,
  })
})
app.patch('/v1/customer/preferences', async c => {
  const request = await json(c, z.object({
    pickupUpdates: z.boolean().optional(),
    dropAlerts: z.boolean().optional(),
  }).refine(data => data.pickupUpdates !== undefined || data.dropAlerts !== undefined))
  if (!request.success) return fail(c, 400, 'invalid_preferences')
  const existing = await db(c).prepare('SELECT pickup_updates, drop_alerts FROM notification_preferences WHERE user_id=?')
    .bind(c.get('user')).first()
  const pickupUpdates = request.data.pickupUpdates ?? (existing ? Boolean(existing.pickup_updates) : true)
  const dropAlerts = request.data.dropAlerts ?? (existing ? Boolean(existing.drop_alerts) : true)
  await db(c).prepare(`
    INSERT INTO notification_preferences(user_id, pickup_updates, drop_alerts) VALUES(?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET pickup_updates=excluded.pickup_updates, drop_alerts=excluded.drop_alerts
  `).bind(c.get('user'), Number(pickupUpdates), Number(dropAlerts)).run()
  return c.json({ pickupUpdates, dropAlerts })
})
app.get('/v1/customer/follows', async c => {
  const now = Date.now()
  const { results } = await db(c).prepare(`
    SELECT f.shop_id AS shopId, s.name, s.locality, s.latitude, s.longitude,
      f.radius_km AS radiusKm, f.created_at AS createdAt,
      (SELECT a.address_json FROM merchant_applications a WHERE a.shop_id=s.id ORDER BY a.created_at, a.id LIMIT 1) AS addressJson,
      (SELECT count(*) FROM batches b WHERE b.shop_id=s.id AND b.stock>0 AND b.suspended=0 AND b.moderation_status='approved' AND b.pickup_until>? AND b.price_paise<b.original_paise) AS dealCount
    FROM shop_follows f JOIN shops s ON s.id=f.shop_id
    WHERE f.user_id=? AND s.verified=1 ORDER BY f.created_at DESC LIMIT 50
  `).bind(now, c.get('user')).all()
  return c.json({
    items: results.map(({ addressJson, ...item }) => {
      const timings = parseShopTimings(addressJson)
      return {
        ...item,
        address: formatShopAddress(addressJson),
        openTime: timings.openTime,
        closeTime: timings.closeTime,
      }
    }),
  })
})
app.put('/v1/customer/follows/:shopId', async c => {
  const shopId = id.safeParse(c.req.param('shopId'))
  if (!shopId.success) return fail(c, 404, 'shop_not_found')
  const capped = await limit(c, 'BOOKING_LIMIT', c.get('user'))
  if (capped) return capped
  const input = await json(c, z.object({
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    radiusKm: z.number().min(0.5).max(100).optional(),
  }).optional().transform(val => val ?? {}))
  if (!input.success) return fail(c, 400, 'invalid_follow_request')
  const shop = await db(c).prepare('SELECT id FROM shops WHERE id=? AND verified=1').bind(shopId.data).first()
  if (!shop) return fail(c, 404, 'shop_not_found')
  const count = await db(c).prepare('SELECT count(*) AS count FROM shop_follows WHERE user_id=?').bind(c.get('user')).first()
  const existing = await db(c).prepare('SELECT 1 AS ok FROM shop_follows WHERE user_id=? AND shop_id=?').bind(c.get('user'), shop.id).first()
  if (!existing && (count?.count ?? 0) >= 50) return fail(c, 403, 'follow_limit_reached')
  const { latitude, longitude, radiusKm } = input.data
  const hasCoords = latitude !== undefined && longitude !== undefined && radiusKm !== undefined
  await db(c).prepare(`
    INSERT INTO shop_follows(user_id,shop_id,latitude,longitude,radius_km,created_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(user_id,shop_id) DO UPDATE SET
      latitude=excluded.latitude, longitude=excluded.longitude, radius_km=excluded.radius_km
  `).bind(c.get('user'), shop.id, hasCoords ? latitude : null, hasCoords ? longitude : null, hasCoords ? radiusKm : null, Date.now()).run()
  return c.json({ following: true, shopId: shop.id })
})
app.delete('/v1/customer/follows/:shopId', async c => {
  const shopId = id.safeParse(c.req.param('shopId'))
  if (!shopId.success) return fail(c, 404, 'shop_not_found')
  await db(c).prepare('DELETE FROM shop_follows WHERE user_id=? AND shop_id=?').bind(c.get('user'), shopId.data).run()
  return c.json({ following: false, shopId: shopId.data })
})
app.get('/v1/customer/cravings', async c => {
  const { results } = await db(c).prepare(`
    SELECT id, keyword, locality, radius_km AS radiusKm, min_discount AS minDiscount, latitude, longitude, created_at AS createdAt
    FROM craving_alerts
    WHERE user_id=?
    ORDER BY created_at DESC
    LIMIT 20
  `).bind(c.get('user')).all()
  return c.json({ items: results })
})
app.post('/v1/customer/cravings', async c => {
  const input = await json(c, z.object({
    keyword: z.string().trim().min(2).max(50),
    locality: z.string().trim().min(1).max(80).default('Thane West'),
    radiusKm: z.number().min(1).max(25).default(5),
    minDiscount: z.number().int().min(15).max(90).default(40),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  }))
  if (!input.success) return fail(c, 400, 'invalid_craving_alert')
  const countRow = await db(c).prepare('SELECT count(*) AS count FROM craving_alerts WHERE user_id=?').bind(c.get('user')).first()
  const keywordNorm = input.data.keyword.toLowerCase().replace(/\s+/g, ' ').trim()
  const existing = await db(c).prepare('SELECT id FROM craving_alerts WHERE user_id=? AND keyword_norm=?').bind(c.get('user'), keywordNorm).first()
  if (!existing && (countRow?.count ?? 0) >= 15) return fail(c, 403, 'craving_limit_reached')
  const alertId = existing?.id || crypto.randomUUID()
  const now = Date.now()
  await db(c).prepare(`
    INSERT INTO craving_alerts(id, user_id, keyword, keyword_norm, latitude, longitude, locality, radius_km, min_discount, created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id, keyword_norm) DO UPDATE SET
      keyword=excluded.keyword, latitude=excluded.latitude, longitude=excluded.longitude,
      locality=excluded.locality, radius_km=excluded.radius_km, min_discount=excluded.min_discount
  `).bind(
    alertId, c.get('user'), input.data.keyword, keywordNorm,
    input.data.latitude ?? null, input.data.longitude ?? null,
    input.data.locality, input.data.radiusKm, input.data.minDiscount, now,
  ).run()
  return c.json({
    id: alertId, keyword: input.data.keyword, locality: input.data.locality,
    radiusKm: input.data.radiusKm, minDiscount: input.data.minDiscount, createdAt: now,
  }, existing ? 200 : 201)
})
app.delete('/v1/customer/cravings/:id', async c => {
  const alertId = id.safeParse(c.req.param('id'))
  if (!alertId.success) return fail(c, 404, 'craving_not_found')
  const deleted = await db(c).prepare('DELETE FROM craving_alerts WHERE id=? AND user_id=? RETURNING id')
    .bind(alertId.data, c.get('user')).first()
  return deleted ? c.json({ deleted: true, id: deleted.id }) : fail(c, 404, 'craving_not_found')
})
app.get('/v1/customer/notifications', async c => {
  const { results } = await db(c).prepare(`
    SELECT order_id AS orderId,event,created_at AS createdAt FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 30
  `).bind(c.get('user')).all()
  return c.json({ items: results })
})
app.get('/v1/customer/live-alerts', async c => {
  const userId = c.get('user')
  const [pickupRows, dropRows, promoRows] = await Promise.all([
    db(c).prepare(`
      SELECT n.id, n.order_id AS orderId, n.event, n.created_at AS createdAt,
        (SELECT p.name FROM order_items i JOIN batches b ON b.id=i.batch_id JOIN products p ON p.id=b.product_id
          WHERE i.order_id=n.order_id ORDER BY i.batch_id LIMIT 1) AS productName
      FROM notifications n
      WHERE n.user_id=?
      ORDER BY n.id DESC LIMIT 8
    `).bind(userId).all(),
    db(c).prepare(`
      SELECT a.id, a.shop_id AS shopId, a.batch_id AS batchId, a.created_at AS createdAt,
        s.name AS shopName, p.name AS productName, b.price_paise AS pricePaise, b.original_paise AS originalPaise
      FROM shop_drop_alerts a
      JOIN shops s ON s.id=a.shop_id
      JOIN batches b ON b.id=a.batch_id
      JOIN products p ON p.id=b.product_id
      WHERE a.user_id=? AND a.push_state<>'skipped'
      ORDER BY a.id DESC LIMIT 8
    `).bind(userId).all(),
    db(c).prepare(`
      SELECT a.id, a.kind, a.shop_id AS shopId, a.batch_id AS batchId, a.keyword,
        a.old_price_paise AS oldPricePaise, a.new_price_paise AS newPricePaise,
        a.mins_left AS minsLeft, a.created_at AS createdAt,
        s.name AS shopName, p.name AS productName, b.price_paise AS pricePaise, b.original_paise AS originalPaise
      FROM promo_alerts a
      JOIN shops s ON s.id=a.shop_id
      JOIN batches b ON b.id=a.batch_id
      JOIN products p ON p.id=b.product_id
      WHERE a.user_id=? AND a.push_state<>'skipped'
      ORDER BY a.id DESC LIMIT 8
    `).bind(userId).all(),
  ])
  const rupee = paise => `₹${Math.round(Number(paise || 0) / 100)}`
  const merged = [
    ...pickupRows.results.map(r => ({
      id: `notif:${r.id}`,
      kind: r.event,
      title: r.event === 'expiring_soon' ? 'Pickup reminder' : 'Pickup update',
      body: r.event === 'expiring_soon'
        ? `Your ${r.productName || 'LastCart'} pickup expires within 10 min`
        : `${r.productName || 'Pickup'} status updated`,
      orderId: r.orderId,
      createdAt: r.createdAt,
    })),
    ...dropRows.results.map(r => ({
      id: `drop:${r.id}`,
      kind: 'shop_drop',
      title: `${r.shopName} dropped a deal`,
      body: `${r.productName} · ${rupee(r.pricePaise)} (was ${rupee(r.originalPaise)})`,
      batchId: r.batchId,
      shopId: r.shopId,
      createdAt: r.createdAt,
    })),
    ...promoRows.results.map(r => {
      const pct = r.originalPaise > 0 ? Math.floor((100 * (r.originalPaise - r.pricePaise)) / r.originalPaise) : 0
      return {
        id: `promo:${r.id}`,
        kind: r.kind,
        title: r.kind === 'happy_hour' ? `Happy Hour at ${r.shopName}` : `Craving alert: ${r.keyword || r.productName}`,
        body: r.kind === 'happy_hour'
          ? `${r.productName} slashed from ${rupee(r.oldPricePaise ?? r.originalPaise)} to ${rupee(r.newPricePaise ?? r.pricePaise)}`
          : `${r.shopName} dropped ${r.productName} at ${rupee(r.pricePaise)} (${pct}% off)`,
        batchId: r.batchId,
        shopId: r.shopId,
        createdAt: r.createdAt,
      }
    }),
  ]
  merged.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
  return c.json({ items: merged.slice(0, 15) })
})
app.post('/v1/customer/reports', async c => {
  const request = await json(c, z.object({
    batchId: id,
    reason: z.enum(['item_unavailable','item_damaged','item_expired','wrong_price','listing_inaccurate','other','date_mismatch','unsafe_product']),
    details: z.string().trim().max(500).default(''),
    target: z.enum(['item','shopkeeper']).default('item'),
  }).refine(data => !['listing_inaccurate', 'other'].includes(data.reason) || data.details.length > 0))
  if (!request.success) return fail(c, 400, 'invalid_report')
  const account = c.get('account')
  if (!account && !['date_mismatch','unsafe_product'].includes(request.data.reason)) return fail(c, 403, 'verified_account_required')
  const capped = await limit(c, 'SIGNUP_LIMIT', account ? c.get('user') : `guest-report:${clientAddress(c)}`)
  if (capped) return capped
  const { batchId, reason, details, target } = request.data
  const batch = await db(c).prepare('SELECT id FROM batches WHERE id=? AND moderation_status=\'approved\'').bind(batchId).first()
  if (!batch) return fail(c, 404, 'batch_not_found')
  const result = await db(c).prepare(`
    INSERT INTO customer_reports(id,user_id,batch_id,reason,details,created_at,target) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(user_id,batch_id,reason) DO NOTHING RETURNING id
  `).bind(crypto.randomUUID(), c.get('user'), batchId, reason, details, Date.now(), target).first()
  return c.json({ received: true }, result ? 201 : 200)
})

app.get('/v1/customer/stats', async c => {
  const row = await db(c).prepare(`
    SELECT
      count(DISTINCT o.id) AS completedOrders,
      coalesce(sum((i.original_paise - i.price_paise) * i.quantity), 0) AS totalSavedPaise
    FROM orders o
    LEFT JOIN order_items i ON i.order_id = o.id
    WHERE o.user_id = ? AND o.status = 'collected'
  `).bind(c.get('user')).first()
  return c.json({
    completedOrders: Number(row?.completedOrders ?? 0),
    totalSavedPaise: Number(row?.totalSavedPaise ?? 0),
  })
})

app.get('/v1/customer/account', async c => {
  const account = c.get('account')
  if (!account) return c.json({ email: null, name: null, phone: null, profileCompleted: false })
  const profile = await db(c).prepare(
    'SELECT full_name AS name, phone, terms_version AS termsVersion FROM account_profiles WHERE user_id=?'
  ).bind(account.id).first()
  return c.json({
    email: account.email,
    name: profile?.name ?? account.name ?? null,
    phone: profile?.phone ?? null,
    profileCompleted: Boolean(profile),
  })
})
app.put('/v1/customer/profile', async c => {
  const account = c.get('account')
  if (!account) return fail(c, 401, 'sign_in_required')
  const input = await json(c, z.object({
    name: z.string().trim().min(2).max(80),
    phone: z.string().transform(value => value.replace(/[\s().-]/g, '')).pipe(z.string().regex(/^\+?[0-9]{10,15}$/)),
    termsVersion: z.literal(termsVersion),
  }))
  if (!input.success) {
    const field = input.error.issues[0]?.path[0]
    return fail(c, 400, field === 'phone' ? 'invalid_phone' : field === 'termsVersion' ? 'invalid_terms' : 'invalid_name')
  }
  const now = Date.now()
  await db(c).batch([
    db(c).prepare('UPDATE auth_user SET name=?, updated_at=? WHERE id=?').bind(input.data.name, now, account.authUserId),
    db(c).prepare(`
      INSERT INTO account_profiles(user_id,full_name,phone,terms_version,updated_at) VALUES(?,?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET full_name=excluded.full_name, phone=excluded.phone, terms_version=excluded.terms_version, updated_at=excluded.updated_at
    `).bind(account.id, input.data.name, input.data.phone, input.data.termsVersion, now),
  ])
  return c.json({ email: account.email, name: input.data.name, phone: input.data.phone, profileCompleted: true })
})
app.delete('/v1/customer/account', async c => {
  const account = c.get('account')
  if (!account) return fail(c, 401, 'sign_in_required')
  const input = await json(c, z.object({ confirm: z.literal('DELETE') }))
  if (!input.success) return fail(c, 400, 'confirmation_required')
  const authUserId = account.id.slice(5)
  const passwordAccount = await db(c).prepare(
    "SELECT id FROM auth_account WHERE user_id=? AND provider_id='credential' AND password IS NOT NULL LIMIT 1"
  ).bind(authUserId).first()
  if (passwordAccount) return fail(c, 409, 'password_required')
  const deleted = await db(c).prepare('DELETE FROM auth_user WHERE id=? RETURNING id').bind(authUserId).first()
  return deleted ? c.json({ deleted: true }) : fail(c, 404, 'account_not_found')
})
app.put('/v1/customer/push-device', async c => {
  if (c.env.ENABLE_PUSH !== '1') return fail(c, 503, 'push_not_configured')
  const input = await json(c, z.object({ token: z.string().regex(pushToken) }))
  if (!input.success) return fail(c, 400, 'invalid_push_token')
  await db(c).prepare(`
    INSERT INTO push_devices VALUES(?,?,?) ON CONFLICT(token)
    DO UPDATE SET user_id=excluded.user_id,updated_at=excluded.updated_at
    WHERE push_devices.user_id<>excluded.user_id
  `).bind(input.data.token, c.get('user'), Date.now()).run()
  return c.json({ registered: true })
})
app.delete('/v1/customer/push-device', async c => {
  const input = await json(c, z.object({ token: z.string().regex(pushToken) }))
  if (!input.success) return fail(c, 400, 'invalid_push_token')
  await db(c).prepare('DELETE FROM push_devices WHERE token=? AND user_id=?').bind(input.data.token, c.get('user')).run()
  return c.json({ removed: true })
})
const clockTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

const addressSchema = z.object({
  shopNumber: z.string().trim().min(1).max(50),
  street: z.string().trim().min(2).max(120),
  area: z.string().trim().max(80).optional(),
  city: z.string().trim().min(2).max(80),
  state: z.enum(indiaStatesAndTerritories),
  district: z.string().trim().max(100).optional(),
  pin: z.string().transform(value => value.replace(/\s/g, '')).pipe(z.string().regex(/^[1-9][0-9]{5}$/)),
  latitude: z.number().finite().min(6).max(38).optional(),
  longitude: z.number().finite().min(68).max(98).optional(),
  openTime: clockTimeSchema.optional(),
  closeTime: clockTimeSchema.optional(),
  showOnRadar: z.boolean().optional(),
}).refine(v => (v.latitude === undefined) === (v.longitude === undefined), { message: 'invalid_coordinates' })
  .refine(v => (v.openTime === undefined) === (v.closeTime === undefined), { message: 'invalid_shop_timings' })

app.get('/v1/pincode/:pin', async c => {
  const limited = await limit(c, 'MERCHANT_LIMIT', clientAddress(c))
  if (limited) return limited
  const rawPin = c.req.param('pin')?.trim()
  if (!/^[1-9][0-9]{5}$/.test(rawPin || '')) return fail(c, 400, 'invalid_shop_pin')
  const info = await lookupIndiaPin(rawPin, c.env)
  return info ? c.json(info) : fail(c, 404, 'pincode_not_found')
})

app.post('/v1/customer/merchant-application', async c => {
  const account = c.get('account')
  if (!account) return fail(c, 403, 'verified_account_required')
  const limited = await limit(c, 'SIGNUP_LIMIT', account.id)
  if (limited) return limited
  const input = await json(c, addressSchema.extend({
    name: z.string().trim().min(2).max(80),
    termsVersion: z.literal(termsVersion),
    phone: z.string().transform(value => value.replace(/[\s().-]/g, '')).pipe(z.string().regex(/^\+?[0-9]{10,15}$/)),
    challenge: z.string().min(1).max(2048).optional(),
  }))
  if (!input.success) {
    const field = input.error.issues[0]?.path[0]
    const errors = {
      name: 'invalid_shop_name', shopNumber: 'invalid_shop_number', street: 'invalid_shop_street',
      area: 'invalid_shop_area', city: 'invalid_shop_city', district: 'invalid_shop_district',
      state: 'invalid_shop_state', pin: 'invalid_shop_pin', phone: 'invalid_shop_phone',
      termsVersion: 'invalid_shop_terms', challenge: 'challenge_failed',
    }
    return fail(c, 400, Object.hasOwn(errors, field) ? errors[field] : 'invalid_application')
  }
  if (input.data.district !== undefined && !indiaDistrictsByState[input.data.state].includes(input.data.district)) {
    return fail(c, 400, 'invalid_shop_district')
  }
  if (!await verifyApplicationChallenge(c.env, input.data.challenge)) return fail(c, 403, 'challenge_failed')
  const existingCount = await db(c).prepare('SELECT count(*) AS count FROM merchant_applications WHERE user_id=?').bind(account.id).first()
  if ((existingCount?.count ?? 0) >= maxShopsPerAccount) return fail(c, 403, 'shop_limit_reached')
  const id = crypto.randomUUID()
  const shop = crypto.randomUUID()
  const { name, phone, challenge, termsVersion: acceptedTerms, ...address } = input.data
  const point = await resolveShopLocation(address, c.env)
  const storedAddress = point && address.latitude == null ? { ...address, latitude: point.latitude, longitude: point.longitude } : address
  const now = Date.now()
  await db(c).batch([
    db(c).prepare('INSERT INTO shops VALUES(?,?,?,?,?,1)').bind(shop, name, address.area || address.city, point?.latitude ?? 0, point?.longitude ?? 0),
    db(c).prepare(`
      INSERT INTO merchant_applications(id,user_id,shop_id,email,phone,license_number,created_at,address_json,terms_version,status) VALUES(?,?,?,?,?,?,?,?,?,'approved')
    `).bind(id, account.id, shop, account.email, phone, '', now, JSON.stringify(storedAddress), acceptedTerms),
    db(c).prepare('INSERT INTO merchant_billing_owners(shop_id,owner_id,created_at) VALUES(?,?,?)').bind(shop, account.id, now),
    db(c).prepare('INSERT INTO merchant_memberships(user_id,shop_id) VALUES(?,?)').bind(account.id, shop),
  ])
  if (account.email) {
    const portalOrigin = (c.env.BETTER_AUTH_URL || new URL(c.req.url).origin).replace(/\/$/, '')
    const mailTask = sendTransactionalEmail(c.env, {
      to: account.email,
      subject: `Your shop "${name}" is verified on LastCart`,
      text: `Welcome to LastCart!\n\nYour shop "${name}" is now verified and ready to list surplus stock with 3 complimentary listing credits and 0% commission on store pickups.\n\nManage your shop plan and web billing anytime here:\n${portalOrigin}/billing\n\nTerms: ${portalOrigin}/terms\nPrivacy Policy: ${portalOrigin}/privacy`,
      idempotencyKey: `shop-welcome-${shop}`,
    })
    try { c.executionCtx.waitUntil(mailTask) } catch {}
  }
  return c.json({ id, shopId: shop, status: 'approved', locationMatched: Boolean(point), address: storedAddress }, 201)
})
app.get('/v1/customer/merchant-application', async c => {
  const { results } = await db(c).prepare(`
    SELECT a.id,a.shop_id AS shopId,a.status,s.name,s.locality,a.phone,
      CASE WHEN s.latitude<>0 OR s.longitude<>0 THEN 1 ELSE 0 END AS locationMatched,
      a.address_json AS addressJson,s.latitude,s.longitude
    FROM merchant_applications a
    JOIN shops s ON s.id=a.shop_id WHERE a.user_id=? ORDER BY a.created_at DESC LIMIT 20
  `).bind(c.get('user')).all()
  return c.json({
    items: results.map(({ addressJson, latitude, longitude, ...item }) => {
      const address = addressJson ? safeJsonParse(addressJson) : null
      return {
        ...item,
        address,
        showOnRadar: address?.showOnRadar !== false,
        ...(address?.openTime && address?.closeTime ? { openTime: address.openTime, closeTime: address.closeTime } : {}),
        ...(Number.isFinite(latitude) && Number.isFinite(longitude) && (latitude !== 0 || longitude !== 0) ? { latitude, longitude } : {}),
      }
    }),
  })
})

app.get('/v1/images/:batch/:image', async c => {
  const key = `batch/${c.req.param('batch')}/${c.req.param('image')}`
  if (!validImageKey(key)) return fail(c, 404, 'image_not_found')
  const visible = await db(c).prepare(`
    SELECT b.id FROM batches b JOIN shops s ON s.id=b.shop_id
    WHERE b.image_key=? AND b.moderation_status='approved' AND b.suspended=0 AND s.verified=1
  `).bind(key).first()
  if (!visible) return fail(c, 404, 'image_not_found')
  const object = await readImage(c.env, key)
  if (!object) return fail(c, 404, 'image_not_found')
  return c.body(object.body, 200, { 'Content-Type': object.contentType, 'Cache-Control': 'public,max-age=86400,immutable' })
})

app.use('/v1/operator/*', async (c, next) => {
  const capped = await limit(c, 'MERCHANT_LIMIT', clientAddress(c))
  if (capped) return capped
  if (!strongSecret(c.env.OPERATOR_KEY) || !await equalSecrets(bearer(c), c.env.OPERATOR_KEY)) {
    await limit(c, 'AUTH_LIMIT', 'operator-auth-fail')
    return fail(c, 401, 'operator_required')
  }
  await next()
})
app.get('/v1/operator/merchant-applications', async c => {
  const { results } = await db(c).prepare(`
    SELECT a.id,a.email,a.phone,a.address_json AS addressJson,s.name,s.locality, (s.latitude != 0 OR s.longitude != 0) AS locationMatched
    FROM merchant_applications a JOIN shops s ON s.id=a.shop_id WHERE a.status='pending' ORDER BY a.created_at LIMIT 50
  `).all()
  return c.json({ items: results.map(({ addressJson, locationMatched, ...item }) => ({ ...item, address: addressJson ? safeJsonParse(addressJson) : null, locationMatched: Boolean(locationMatched) })) })
})
app.post('/v1/operator/merchant-applications/:id/review', async c => {
  const appId = id.safeParse(c.req.param('id'))
  if (!appId.success) return fail(c, 404, 'application_already_reviewed')
  const input = await json(c, z.object({ decision: z.enum(['approved','rejected']) }))
  if (!input.success) return fail(c, 400, 'invalid_review')
  const pending = await db(c).prepare(`
    SELECT a.shop_id AS shopId,a.address_json AS addressJson,s.latitude,s.longitude
    FROM merchant_applications a JOIN shops s ON s.id=a.shop_id WHERE a.id=? AND a.status='pending'
  `).bind(appId.data).first()
  if (!pending) return fail(c, 409, 'application_already_reviewed')
  let point = pending
  if (input.data.decision === 'approved' && pending.addressJson && pending.latitude === 0 && pending.longitude === 0) {
    const parsedAddress = safeJsonParse(pending.addressJson)
    if (!parsedAddress) return fail(c, 422, 'shop_address_not_matched')
    point = await resolveShopLocation(parsedAddress, c.env)
    if (!point) return fail(c, 422, 'shop_address_not_matched')
  }
  const result = await db(c).batch([
    db(c).prepare(`
      INSERT INTO merchant_memberships(user_id,shop_id)
      SELECT user_id,shop_id FROM merchant_applications WHERE id=? AND status='pending' AND ?='approved'
      ON CONFLICT(user_id,shop_id) DO NOTHING
    `).bind(appId.data, input.data.decision),
    db(c).prepare(`
      UPDATE shops SET verified=1, latitude=?, longitude=? WHERE id=(SELECT shop_id FROM merchant_applications WHERE id=? AND status='pending')
      AND ?='approved'
    `).bind(point.latitude, point.longitude, appId.data, input.data.decision),
    db(c).prepare("UPDATE merchant_applications SET status=? WHERE id=? AND status='pending' RETURNING id,status")
      .bind(input.data.decision, appId.data),
  ])
  return result[2].results[0] ? c.json(result[2].results[0]) : fail(c, 409, 'application_already_reviewed')
})
app.get('/v1/operator/listing-review', async c => {
  const { results } = await db(c).prepare(`
    SELECT b.id,b.shop_id AS shopId,p.name,p.brand,p.category,b.description,b.notes,b.image_key AS imageKey,s.name AS shop
    FROM batches b JOIN products p ON p.id=b.product_id JOIN shops s ON s.id=b.shop_id
    WHERE b.moderation_status='pending' AND b.suspended=0 AND b.pickup_until>?
    ORDER BY b.pickup_until,b.id LIMIT 50
  `).bind(Date.now()).all()
  return c.json({
    items: results.map(({ imageKey, ...item }) => ({
      ...item,
      imagePath: imageKey && validImageKey(imageKey) ? `/v1/operator/images/${imageKey.slice(6)}` : null,
    })),
  })
})
app.get('/v1/operator/images/:batch/:image', async c => {
  const key = `batch/${c.req.param('batch')}/${c.req.param('image')}`
  if (!validImageKey(key)) return fail(c, 404, 'image_not_found')
  const object = await readImage(c.env, key)
  if (!object) return fail(c, 404, 'image_not_found')
  return c.body(object.body, 200, { 'Content-Type': object.contentType, 'Cache-Control': 'private,no-store' })
})
app.post('/v1/operator/listing-review/:id', async c => {
  const batchId = id.safeParse(c.req.param('id'))
  if (!batchId.success) return fail(c, 404, 'listing_unavailable')
  const input = await json(c, z.object({ decision: z.enum(['approved','rejected']) }))
  if (!input.success) return fail(c, 400, 'invalid_review')
  const result = await db(c).prepare(`
    UPDATE batches SET moderation_status=?
    WHERE id=? AND moderation_status='pending' AND suspended=0 AND pickup_until>?
    RETURNING id,moderation_status AS moderationStatus
  `).bind(input.data.decision, batchId.data, Date.now()).first()
  if (result && input.data.decision === 'approved') {
    try { c.executionCtx?.waitUntil(sendPendingDropAlerts(c.env)) } catch {}
  }
  return result ? c.json(result) : fail(c, 409, 'listing_unavailable')
})
app.post('/v1/operator/merchant-billing/grant', async c => {
  const input = await json(c, z.object({ shopId: id, plan: z.enum(['monthly','yearly','item']), reference: id }))
  if (!input.success) return fail(c, 400, 'invalid_billing_grant')
  const { shopId, plan, reference } = input.data
  const result = await grantPlan(db(c), shopId, plan, reference)
  if (result) {
    const notifyTask = sendPlanActivationNotifications(db(c), c.env, {
      shopId,
      plan,
      expiresAt: result.expiresAt ?? null,
      reference,
      kindLabel: 'Admin Plan Grant',
    })
    try { c.executionCtx.waitUntil(notifyTask) } catch { await notifyTask }
  }
  return result ? c.json(result, 201) : fail(c, 409, 'grant_conflict')
})
app.get('/v1/operator/billing/upi-requests', async c => c.json(await listDirectUpiRequests(db(c))))
app.post('/v1/operator/billing/upi-requests/:id/review', async c => {
  const reqId = id.safeParse(c.req.param('id'))
  if (!reqId.success) return fail(c, 404, 'upi_request_not_found')
  const input = await json(c, z.object({ decision: z.enum(['approved', 'rejected']) }))
  if (!input.success) return fail(c, 400, 'invalid_review')
  const result = await reviewDirectUpiRequest(db(c), c.env, {
    requestId: reqId.data,
    decision: input.data.decision,
  })
  if (result.error) return fail(c, result.status, result.error)
  return c.json(result)
})

app.post('/v1/operator/merchant-access', async c => {
  const request = await json(c, z.object({ shopId: id, label: z.string().trim().min(2).max(60) }))
  if (!request.success) return fail(c, 400, 'invalid_access_request')
  const shop = await db(c).prepare('SELECT id FROM shops WHERE id=? AND verified=1').bind(request.data.shopId).first()
  if (!shop) return fail(c, 404, 'verified_shop_required')
  const accessKey = sessionToken()
  const now = Date.now()
  await db(c).batch([
    db(c).prepare('INSERT INTO merchant_credentials VALUES(?,?,?,?,NULL)')
      .bind(await digest(accessKey), shop.id, request.data.label, now),
    db(c).prepare('INSERT INTO audit_logs(shop_id,entity_id,event,detail,created_at) VALUES(?,?,?,?,?)')
      .bind(shop.id, shop.id, 'operator_key_issued', request.data.label, now),
  ])
  return c.json({ accessKey, shopId: shop.id }, 201)
})
app.get('/v1/operator/merchant-credentials', async c => {
  const shopFilter = id.safeParse(c.req.query('shopId'))
  const query = shopFilter.success
    ? db(c).prepare('SELECT substr(key_hash,1,12) AS keyPrefix,shop_id AS shopId,label,created_at AS createdAt,revoked_at AS revokedAt FROM merchant_credentials WHERE shop_id=? ORDER BY created_at DESC LIMIT 100').bind(shopFilter.data)
    : db(c).prepare('SELECT substr(key_hash,1,12) AS keyPrefix,shop_id AS shopId,label,created_at AS createdAt,revoked_at AS revokedAt FROM merchant_credentials ORDER BY created_at DESC LIMIT 100')
  const { results } = await query.all()
  return c.json({ items: results })
})
app.post('/v1/operator/merchant-access/revoke', async c => {
  const input = await json(c, z.object({
    shopId: id,
    keyPrefix: z.string().regex(/^[0-9a-f]{12}$/),
  }))
  if (!input.success) return fail(c, 400, 'invalid_revoke_request')
  const now = Date.now()
  const [updated] = await db(c).batch([
    db(c).prepare(`
      UPDATE merchant_credentials SET revoked_at=?
      WHERE shop_id=? AND substr(key_hash,1,12)=? AND revoked_at IS NULL
      RETURNING shop_id AS shopId, substr(key_hash,1,12) AS keyPrefix, revoked_at AS revokedAt
    `).bind(now, input.data.shopId, input.data.keyPrefix),
    db(c).prepare('INSERT INTO audit_logs(shop_id,entity_id,event,detail,created_at) VALUES(?,?,?,?,?)')
      .bind(input.data.shopId, input.data.shopId, 'operator_key_revoked', input.data.keyPrefix, now),
  ])
  return updated.results[0] ? c.json(updated.results[0]) : fail(c, 404, 'credential_not_found')
})
app.get('/v1/operator/shops', async c => {
  const { results } = await db(c).prepare(`
    SELECT s.id, s.name, s.locality, s.verified,
      (SELECT count(*) FROM batches b WHERE b.shop_id=s.id AND b.suspended=0 AND b.moderation_status='approved') AS liveBatches
    FROM shops s ORDER BY s.verified DESC, s.name LIMIT 100
  `).all()
  return c.json({ items: results })
})
app.post('/v1/operator/shops/:id/suspend', async c => {
  const shopId = id.safeParse(c.req.param('id'))
  if (!shopId.success) return fail(c, 404, 'shop_not_found')
  const now = Date.now()
  const [updated] = await db(c).batch([
    db(c).prepare('UPDATE shops SET verified=0 WHERE id=? RETURNING id,name,verified').bind(shopId.data),
    db(c).prepare('UPDATE batches SET suspended=1 WHERE shop_id=? AND suspended=0').bind(shopId.data),
    db(c).prepare("UPDATE orders SET status=CASE WHEN expires_at<=? THEN 'expired' ELSE 'cancelled' END WHERE shop_id=? AND status='reserved'").bind(now, shopId.data),
    db(c).prepare('UPDATE merchant_memberships SET enabled=0 WHERE shop_id=? AND enabled=1').bind(shopId.data),
    db(c).prepare('UPDATE merchant_credentials SET revoked_at=? WHERE shop_id=? AND revoked_at IS NULL').bind(now, shopId.data),
    db(c).prepare('INSERT INTO audit_logs(shop_id,entity_id,event,created_at) SELECT id,id,?,? FROM shops WHERE id=?').bind('operator_shop_suspended', now, shopId.data),
  ])
  return updated.results[0] ? c.json({ ...updated.results[0], suspended: true }) : fail(c, 404, 'shop_not_found')
})

app.use('/v1/merchant/*', async (c, next) => {
  const cap = await limit(c, 'MERCHANT_LIMIT', clientAddress(c))
  if (cap) return cap
  const token = bearer(c)
  const entry = hex.safeParse(token).success && await db(c).prepare(`
    SELECT m.shop_id FROM merchant_credentials m JOIN shops s ON s.id=m.shop_id
    WHERE m.key_hash=? AND m.revoked_at IS NULL AND s.verified=1
  `).bind(await digest(token)).first()
  if (entry) {
    c.set('shop', entry.shop_id)
    c.set('merchantAuthType', 'key')
  } else if (strongSecret(c.env.MERCHANT_KEY) && c.env.MERCHANT_SHOP_ID && await equalSecrets(token, c.env.MERCHANT_KEY)) {
    const shop = await db(c).prepare('SELECT id FROM shops WHERE id=? AND verified=1').bind(c.env.MERCHANT_SHOP_ID).first()
    if (!shop) return fail(c, 401, 'merchant_required')
    c.set('shop', shop.id)
    c.set('merchantAuthType', 'key')
  } else {
    const account = await accountSession(c)
    const shop = id.safeParse(c.req.header('X-LastCart-Shop'))
    const membership = account && shop.success && await db(c).prepare(`
      SELECT m.shop_id FROM merchant_memberships m JOIN shops s ON s.id=m.shop_id
      WHERE m.shop_id=? AND m.user_id=? AND m.enabled=1
    `).bind(shop.data, account.id).first()
    if (!membership) {
      await limit(c, 'AUTH_LIMIT', `merchant-fail:${clientAddress(c)}`)
      return fail(c, 401, 'merchant_required')
    }
    c.set('shop', membership.shop_id)
    c.set('merchantAuthType', 'account')
    c.set('account', account)
  }
  await next()
})

app.get('/v1/merchant/billing', async c => c.json(await billingOverview(db(c), c.get('shop'), Date.now(), c.env)))
app.post('/v1/merchant/billing/checkout-session', async c => {
  const input = await json(c, z.object({
    plan: z.enum(['monthly', 'yearly', 'item']),
    returnUrl: z.string().max(400).optional(),
  }))
  if (!input.success) return fail(c, 400, 'invalid_plan')
  const portalOrigin = (c.env.BETTER_AUTH_URL || new URL(c.req.url).origin).replace(/\/$/, '')
  const result = await createCheckoutSession(db(c), c.env, {
    shopId: c.get('shop'),
    account: c.get('account') ?? null,
    plan: input.data.plan,
    portalOrigin,
    returnUrl: input.data.returnUrl,
  })
  if (result.error) return fail(c, result.status, result.error)
  return c.json(result, 201)
})
app.post('/v1/merchant/billing/portal-session', async c => {
  const body = await c.req.json().catch(() => ({}))
  const parsed = z.object({ returnUrl: z.string().max(400).optional() }).safeParse(body ?? {})
  if (!parsed.success) return fail(c, 400, 'invalid_portal_request')
  const portalOrigin = (c.env.BETTER_AUTH_URL || new URL(c.req.url).origin).replace(/\/$/, '')
  const result = await createBillingPortalHubSession(db(c), {
    shopId: c.get('shop'),
    account: c.get('account') ?? null,
    portalOrigin,
    returnUrl: parsed.data.returnUrl,
  })
  if (result.error) return fail(c, result.status, result.error)
  return c.json(result, 201)
})
app.get('/v1/merchant/analytics', async c => c.json(await shopAnalytics(db(c), c.get('shop'))))
app.get('/v1/merchant/pickups', async c => c.json(await merchantPickups(db(c), c.get('shop'), c.env.PICKUP_SECRET)))

app.get('/v1/merchant/location', async c => {
  const row = await db(c).prepare(`
    SELECT s.id AS shopId, s.name, s.locality, s.latitude, s.longitude, a.address_json AS addressJson
    FROM shops s
    LEFT JOIN merchant_applications a ON a.id=(SELECT id FROM merchant_applications WHERE shop_id=s.id ORDER BY created_at,id LIMIT 1)
    WHERE s.id=?
  `).bind(c.get('shop')).first()
  if (!row) return fail(c, 404, 'application_not_found')
  const address = row.addressJson ? safeJsonParse(row.addressJson) : null
  const hasCoords = Number.isFinite(row.latitude) && Number.isFinite(row.longitude) && (row.latitude !== 0 || row.longitude !== 0)
  return c.json({
    shopId: row.shopId,
    name: row.name,
    locality: row.locality,
    locationMatched: hasCoords,
    showOnRadar: address?.showOnRadar !== false,
    address,
    ...(address?.openTime && address?.closeTime ? { openTime: address.openTime, closeTime: address.closeTime } : {}),
    ...(hasCoords ? { latitude: row.latitude, longitude: row.longitude } : {}),
  })
})
app.patch('/v1/merchant/radar', async c => {
  if (c.get('merchantAuthType') === 'key') return fail(c, 403, 'account_required')
  const input = await json(c, z.object({ showOnRadar: z.boolean() }))
  if (!input.success) return fail(c, 400, 'invalid_radar_setting')
  const appRow = await db(c).prepare(
    'SELECT id, address_json AS addressJson FROM merchant_applications WHERE shop_id=? ORDER BY created_at,id LIMIT 1'
  ).bind(c.get('shop')).first()
  if (!appRow) return fail(c, 404, 'application_not_found')
  const existing = (appRow.addressJson && safeJsonParse(appRow.addressJson)) || {}
  const updatedAddress = { ...existing, showOnRadar: input.data.showOnRadar }
  await db(c).batch([
    db(c).prepare('UPDATE merchant_applications SET address_json=? WHERE id=?')
      .bind(JSON.stringify(updatedAddress), appRow.id),
    db(c).prepare('INSERT INTO audit_logs(shop_id,entity_id,event,detail,created_at) VALUES(?,?,?,?,?)')
      .bind(c.get('shop'), c.get('shop'), 'shop_radar_toggled', input.data.showOnRadar ? 'visible' : 'hidden', Date.now()),
  ])
  return c.json({ showOnRadar: input.data.showOnRadar })
})
app.patch('/v1/merchant/profile', async c => {
  if (c.get('merchantAuthType') === 'key') return fail(c, 403, 'account_required')
  const input = await json(c, z.object({
    name: z.string().trim().min(2).max(80).optional(),
    phone: z.string().trim().transform(v => v.replace(/[\s().-]/g, '')).pipe(z.string().regex(/^\+?[0-9]{10,15}$/)).optional(),
  }).refine(data => data.name !== undefined || data.phone !== undefined))
  if (!input.success) {
    const field = input.error?.issues?.[0]?.path?.[0]
    return fail(c, 400, field === 'phone' ? 'invalid_shop_phone' : 'invalid_shop_name')
  }
  const row = await db(c).prepare(`
    SELECT s.id AS shopId, s.name, COALESCE(a.phone, '') AS phone
    FROM shops s
    LEFT JOIN merchant_applications a ON a.id=(SELECT id FROM merchant_applications WHERE shop_id=s.id ORDER BY created_at,id LIMIT 1)
    WHERE s.id=?
  `).bind(c.get('shop')).first()
  if (!row) return fail(c, 404, 'application_not_found')
  const nextName = input.data.name ?? row.name
  const nextPhone = input.data.phone ?? row.phone
  const now = Date.now()
  await db(c).batch([
    ...(input.data.name !== undefined ? [
      db(c).prepare('UPDATE shops SET name=? WHERE id=?').bind(nextName, c.get('shop')),
      db(c).prepare('UPDATE batch_search SET shop=? WHERE batch_id IN (SELECT id FROM batches WHERE shop_id=?)').bind(nextName, c.get('shop')),
    ] : []),
    ...(input.data.phone !== undefined ? [
      db(c).prepare('UPDATE merchant_applications SET phone=? WHERE shop_id=?').bind(nextPhone, c.get('shop')),
    ] : []),
    db(c).prepare('INSERT INTO audit_logs(shop_id,entity_id,event,detail,created_at) VALUES(?,?,?,?,?)')
      .bind(c.get('shop'), c.get('shop'), 'shop_profile_updated', nextName, now),
  ])
  return c.json({ shopId: c.get('shop'), name: nextName, phone: nextPhone })
})
app.patch('/v1/merchant/timings', async c => {
  if (c.get('merchantAuthType') === 'key') return fail(c, 403, 'account_required')
  const input = await json(c, z.object({ openTime: clockTimeSchema, closeTime: clockTimeSchema }))
  if (!input.success) return fail(c, 400, 'invalid_shop_timings')
  const appRow = await db(c).prepare(
    'SELECT id, address_json AS addressJson FROM merchant_applications WHERE shop_id=? ORDER BY created_at,id LIMIT 1'
  ).bind(c.get('shop')).first()
  if (!appRow) return fail(c, 404, 'application_not_found')
  const existing = (appRow.addressJson && safeJsonParse(appRow.addressJson)) || {}
  const updatedAddress = { ...existing, openTime: input.data.openTime, closeTime: input.data.closeTime }
  await db(c).prepare('UPDATE merchant_applications SET address_json=? WHERE id=?')
    .bind(JSON.stringify(updatedAddress), appRow.id).run()
  return c.json({ openTime: input.data.openTime, closeTime: input.data.closeTime })
})
app.post('/v1/merchant/location', async c => {
  const capped = await limit(c, 'SIGNUP_LIMIT', `geo:${c.get('shop')}`)
  if (capped) return capped
  const row = await db(c).prepare(`
    SELECT s.verified, s.latitude, s.longitude, a.address_json AS addressJson FROM shops s
    LEFT JOIN merchant_applications a ON a.id=(SELECT id FROM merchant_applications WHERE shop_id=s.id ORDER BY created_at,id LIMIT 1)
    WHERE s.id=?
  `).bind(c.get('shop')).first()
  if (row && (row.latitude !== 0 || row.longitude !== 0)) return c.json({ locationMatched: true })
  const parsedAddress = row?.addressJson && safeJsonParse(row.addressJson)
  if (!parsedAddress) return fail(c, 422, 'shop_address_not_matched')
  const point = await resolveShopLocation(parsedAddress, c.env)
  if (!point) return fail(c, 422, 'shop_address_not_matched')
  await db(c).prepare('UPDATE shops SET latitude=?,longitude=? WHERE id=? AND verified=1')
    .bind(point.latitude, point.longitude, c.get('shop')).run()
  return c.json({ locationMatched: true, latitude: point.latitude, longitude: point.longitude })
})
app.patch('/v1/merchant/location', async c => {
  if (c.get('merchantAuthType') === 'key') return fail(c, 403, 'account_required')
  const capped = await limit(c, 'SIGNUP_LIMIT', `geo:${c.get('shop')}`)
  if (capped) return capped
  const input = await json(c, addressSchema)
  if (!input.success) return fail(c, 400, 'invalid_application')
  if (input.data.district !== undefined && !indiaDistrictsByState[input.data.state].includes(input.data.district)) {
    return fail(c, 400, 'invalid_shop_district')
  }
  const appRow = await db(c).prepare(
    'SELECT a.id, s.verified, s.latitude, s.longitude FROM merchant_applications a JOIN shops s ON s.id=a.shop_id WHERE a.shop_id=? ORDER BY a.created_at,a.id LIMIT 1'
  ).bind(c.get('shop')).first()
  if (!appRow) return fail(c, 404, 'application_not_found')
  const address = input.data
  const point = await resolveShopLocation(address, c.env)
  const hadCoords = appRow.latitude !== 0 || appRow.longitude !== 0
  if (!point && hadCoords) return fail(c, 422, 'shop_address_not_matched')
  const existingApp = await db(c).prepare('SELECT address_json AS addressJson FROM merchant_applications WHERE id=?').bind(appRow.id).first()
  const prevAddr = (existingApp?.addressJson && safeJsonParse(existingApp.addressJson)) || {}
  const baseAddress = {
    ...(prevAddr.openTime && prevAddr.closeTime ? { openTime: prevAddr.openTime, closeTime: prevAddr.closeTime } : {}),
    ...(typeof prevAddr.showOnRadar === 'boolean' ? { showOnRadar: prevAddr.showOnRadar } : {}),
    ...address,
  }
  const storedAddress = point && address.latitude == null ? { ...baseAddress, latitude: point.latitude, longitude: point.longitude } : baseAddress
  const newLocality = address.area || address.city
  const now = Date.now()
  await db(c).batch([
    db(c).prepare('UPDATE merchant_applications SET address_json=? WHERE id=?').bind(JSON.stringify(storedAddress), appRow.id),
    db(c).prepare('UPDATE shops SET locality=?, latitude=?, longitude=? WHERE id=?')
      .bind(newLocality, point?.latitude ?? 0, point?.longitude ?? 0, c.get('shop')),
    db(c).prepare('UPDATE batch_search SET locality=? WHERE batch_id IN (SELECT id FROM batches WHERE shop_id=?)')
      .bind(newLocality, c.get('shop')),
    db(c).prepare('INSERT INTO audit_logs(shop_id,entity_id,event,detail,created_at) VALUES(?,?,?,?,?)')
      .bind(c.get('shop'), c.get('shop'), 'shop_location_updated', newLocality, now),
  ])
  return c.json({
    locationMatched: Boolean(point),
    showOnRadar: storedAddress?.showOnRadar !== false,
    address: storedAddress,
    ...(point ? { latitude: point.latitude, longitude: point.longitude } : {}),
  })
})

app.get('/v1/merchant/batches', async c => {
  const statusFilter = c.req.query('status')
  const now = Date.now()
  const extra = statusFilter === 'active'
    ? ' AND b.suspended=0 AND b.pickup_until>? AND b.moderation_status<>\'rejected\''
    : statusFilter === 'past'
      ? ' AND (b.suspended=1 OR b.pickup_until<=? OR b.moderation_status=\'rejected\')'
      : ''
  const sql = `
    SELECT b.id, p.name, p.brand, p.category, p.art, b.image_key AS imageKey, b.stock, b.price_paise AS pricePaise, b.original_paise AS originalPaise,
      b.date_type AS dateType, b.date_at AS dateAt, b.pickup_from AS pickupFrom, b.pickup_until AS pickupUntil,
      b.suspended, b.moderation_status AS moderationStatus, b.description, b.notes,
      b.show_contact AS showContact, b.listing_kind AS listingKind, b.dietary_tags AS dietaryTags,
      b.happy_hour_enabled AS happyHourEnabled, b.happy_hour_extra_pct AS happyHourExtraPct,
      b.happy_hour_lead_mins AS happyHourLeadMins,
      b.happy_hour_original_paise AS happyHourOriginalPaise, b.happy_hour_triggered_at AS happyHourTriggeredAt
    FROM batches b JOIN products p ON p.id=b.product_id
    WHERE b.shop_id=?${extra}
    ORDER BY CASE WHEN b.suspended=0 AND b.pickup_until>? AND b.moderation_status<>'rejected' THEN 0 ELSE 1 END, b.pickup_until DESC
    LIMIT 100
  `
  const bindings = extra ? [c.get('shop'), now, now] : [c.get('shop'), now]
  const { results } = await db(c).prepare(sql).bind(...bindings).all()
  return c.json({
    items: results.map(({ imageKey, dietaryTags, ...item }) => ({
      ...item,
      imagePath: picturePath(imageKey),
      dietary: (() => { const parsed = safeJsonParse(dietaryTags); return Array.isArray(parsed) ? parsed : [] })(),
    })),
  })
})

app.post('/v1/merchant/batches/:id/withdraw', async c => {
  const batchId = id.safeParse(c.req.param('id'))
  if (!batchId.success) return fail(c, 404, 'batch_not_found')
  const row = await db(c).prepare(`
    UPDATE batches SET moderation_status='rejected', suspended=1
    WHERE id=? AND shop_id=? AND moderation_status='pending'
    RETURNING id,moderation_status AS moderationStatus,suspended
  `).bind(batchId.data, c.get('shop')).first()
  return row ? c.json(row) : fail(c, 409, 'batch_not_pending')
})

app.post('/v1/merchant/batches', async c => {
  const validated = await json(c, listingSchema.and(z.object({ termsVersion: z.literal(termsVersion) })))
  if (!validated.success || validated.data.pickupUntil <= Date.now()) return fail(c, 400, 'invalid_batch')
  const shop = await db(c).prepare('SELECT id,name,locality FROM shops WHERE id=? AND verified=1')
    .bind(c.get('shop')).first()
  if (!shop) return fail(c, 403, 'shop_address_not_matched')
  if (100 * (validated.data.originalPaise - validated.data.pricePaise) < 15 * validated.data.originalPaise) {
    return fail(c, 422, 'discount_too_low')
  }
  const safety = inspectListingSafety(validated.data)
  if (safety.flagged) {
    await db(c).prepare('INSERT INTO audit_logs(shop_id,entity_id,event,detail,created_at) VALUES(?,?,?,?,?)')
      .bind(shop.id, shop.id, 'system_review_flagged', safety.reason ?? 'prohibited', Date.now()).run().catch(() => {})
    return c.json({ error: 'prohibited_listing', category: safety.reason }, 422)
  }
  try {
    const created = await createBatch(db(c), shop, validated.data)
    try {
      c.executionCtx?.waitUntil((async () => {
        await enqueueCravingAlerts(db(c), created.id)
        await Promise.all([sendPendingDropAlerts(c.env), sendPendingPromoAlerts(c.env)])
      })())
    } catch {}
    return c.json(created, 201)
  } catch (error) {
    if (String(error).includes('listing_plan_required')) return fail(c, 402, 'listing_plan_required')
    throw error
  }
})

app.post('/v1/merchant/batches/bulk-close-out', async c => {
  const input = await json(c, z.object({ action: z.enum(['sold_out_all', 'clear_expired', 'extend_expiring']) }))
  if (!input.success) return fail(c, 400, 'invalid_stock_change')
  const result = await bulkCloseOutBatches(db(c), c.get('shop'), input.data.action, Date.now())
  return result ? c.json(result) : fail(c, 400, 'invalid_stock_change')
})

app.post('/v1/merchant/batches/:id/suspend', async c => {
  const batchId = id.safeParse(c.req.param('id'))
  if (!batchId.success) return fail(c, 404, 'batch_not_found')
  const row = await suspendBatch(db(c), batchId.data, c.get('shop'), Date.now())
  return row ? c.json(row) : fail(c, 404, 'batch_not_found')
})

app.post('/v1/merchant/batches/:id/sold-out', async c => {
  const batchId = id.safeParse(c.req.param('id'))
  if (!batchId.success) return fail(c, 404, 'batch_not_found')
  const row = await suspendBatch(db(c), batchId.data, c.get('shop'), Date.now(), true)
  return row ? c.json({ ...row, stock: 0 }) : fail(c, 404, 'batch_not_found')
})

app.patch('/v1/merchant/batches/:id', async c => {
  const batchId = id.safeParse(c.req.param('id'))
  if (!batchId.success) return fail(c, 404, 'batch_not_found')
  const input = await json(c, z.object({
    delta: z.number().int().min(-999).max(999).optional(),
    stock: z.number().int().min(0).max(9999).optional(),
    pricePaise: z.number().int().min(1).max(1_000_000).optional(),
    pickupUntil: z.number().int().positive().optional(),
    dateAt: z.number().int().positive().optional(),
    happyHourEnabled: z.boolean().optional(),
    happyHourExtraPct: z.number().int().min(15).max(50).optional(),
    happyHourLeadMins: z.number().int().min(15).max(2880).optional(),
  }).refine(data => data.delta !== undefined || data.stock !== undefined || data.pricePaise !== undefined || data.pickupUntil !== undefined || data.dateAt !== undefined || data.happyHourEnabled !== undefined || data.happyHourExtraPct !== undefined || data.happyHourLeadMins !== undefined))
  if (!input.success) return fail(c, 400, 'invalid_stock_change')
  const result = await updateBatch(db(c), c.get('shop'), batchId.data, input.data)
  return c.json(result.body, /** @type {import('hono/utils/http-status').ContentfulStatusCode} */ (result.status))
})

app.post('/v1/merchant/voice-parse', async c => {
  const ct = String(c.req.header('Content-Type') ?? '').toLowerCase()
  let audioBytes = null
  let audioBase64 = ''
  let transcript = ''
  let mode = c.req.query('mode') === 'bag_items' ? 'bag_items' : 'listing'
  if (ct.includes('application/json')) {
    const input = await json(c, z.object({
      transcript: z.string().trim().min(2).max(500).optional(),
      audioBase64: z.string().min(16).max(3_800_000).optional(),
      mode: z.enum(['listing', 'bag_items']).optional(),
    }).refine(d => Boolean(d.transcript || d.audioBase64)))
    if (!input.success) return fail(c, 400, 'voice_transcript_required')
    transcript = input.data.transcript || ''
    if (input.data.mode) mode = input.data.mode
    if (input.data.audioBase64) {
      const clean = input.data.audioBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '')
      try {
        const bin = atob(clean)
        const bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        if (bytes.byteLength < 64) return fail(c, 400, 'voice_audio_empty')
        audioBytes = bytes.buffer
        audioBase64 = clean
      } catch {
        return fail(c, 400, 'voice_audio_empty')
      }
    }
  } else if (ct.includes('multipart/form-data')) {
    const form = await c.req.formData().catch(() => null)
    const file = form?.get('audio')
    const rawText = form?.get('transcript')
    const rawMode = form?.get('mode')
    if (typeof rawText === 'string') transcript = rawText
    if (rawMode === 'bag_items') mode = 'bag_items'
    if (file && typeof file !== 'string' && typeof file.arrayBuffer === 'function') {
      const buf = await file.arrayBuffer()
      if (buf.byteLength > 4_000_000) return fail(c, 413, 'request_too_large')
      audioBytes = buf
    }
  } else {
    const buf = await c.req.arrayBuffer().catch(() => null)
    if (buf && buf.byteLength > 0) {
      if (buf.byteLength > 4_000_000) return fail(c, 413, 'request_too_large')
      audioBytes = buf
    }
  }
  const result = await parseVoiceWithWorkersAi(c.env, { audioBytes, audioBase64, transcript, mode })
  if (result.error) return fail(c, result.status, result.error)
  return c.json(result)
})

app.put('/v1/merchant/batches/:id/image', imageBody, async c => {
  const batchId = id.safeParse(c.req.param('id'))
  if (!batchId.success) return fail(c, 404, 'batch_not_found')
  const now = Date.now()
  const target = await db(c).prepare(`
    SELECT b.id FROM batches b JOIN shops s ON s.id=b.shop_id
    WHERE b.id=? AND b.shop_id=? AND b.suspended=0 AND b.moderation_status<>'rejected' AND b.pickup_until>? AND s.verified=1
  `).bind(batchId.data, c.get('shop'), now).first()
  if (!target) return fail(c, 409, 'batch_unavailable')
  const upload = await uploadImage(c.env, c.req.raw, target.id, now)
  if (upload.flagged) {
    await db(c).batch([
      db(c).prepare('UPDATE batches SET image_key=NULL WHERE id=? AND shop_id=?').bind(target.id, c.get('shop')),
      db(c).prepare('INSERT INTO audit_logs(shop_id,entity_id,event,detail,created_at) VALUES(?,?,?,?,?)')
        .bind(c.get('shop'), target.id, 'system_image_flagged', upload.reason ?? 'harmful', now),
    ])
    return c.json({
      error: 'prohibited_image',
      reason: upload.reason ?? 'harmful',
      imageKey: null,
      imagePath: null,
      fallbackSvg: true,
    }, 422)
  }
  if (!upload.key) return fail(c, 400, 'invalid_image')
  await db(c).prepare("UPDATE batches SET image_key=?, moderation_status='approved' WHERE id=? AND shop_id=?")
    .bind(upload.key, target.id, c.get('shop')).run()
  return c.json({ id: target.id, imageKey: upload.key, imagePath: picturePath(upload.key), moderationStatus: 'approved' })
})

async function fetchPickupItems(c, orderId) {
  const { results } = await db(c).prepare(`
    SELECT i.batch_id AS batchId, p.name, p.category, b.listing_kind AS listingKind,
      b.image_key AS imageKey, i.quantity, i.price_paise AS pricePaise, b.stock AS remainingStock
    FROM order_items i
    JOIN batches b ON b.id=i.batch_id
    JOIN products p ON p.id=b.product_id
    WHERE i.order_id=?
    ORDER BY i.batch_id
  `).bind(orderId).all()
  return results.map(({ imageKey, ...item }) => ({
    ...item,
    imagePath: picturePath(imageKey),
  }))
}

app.post('/v1/merchant/pickups/preview', async c => {
  const request = await json(c, z.object({ code: z.union([hex, shortCode]) }))
  if (!request.success) return fail(c, 400, 'invalid_pickup_code')
  const raw = request.data.code.trim()
  const isShort = raw.length === 6
  if (isShort) {
    const capped = await limit(c, 'BOOKING_LIMIT', `short:${c.get('shop')}`)
    if (capped) return capped
  }
  const now = Date.now()
  const hashed = isShort ? await shortCodeHash(c.get('shop'), raw) : await digest(raw)
  const column = isShort ? 'pickup_short_hash' : 'pickup_hash'
  const row = await db(c).prepare(`
    SELECT id, status, expires_at AS expiresAt, created_at AS createdAt
    FROM orders
    WHERE ${column}=? AND shop_id=? AND status='reserved' AND expires_at>?
      AND NOT EXISTS (SELECT 1 FROM order_items i JOIN batches b ON b.id=i.batch_id
        JOIN shops s ON s.id=b.shop_id WHERE i.order_id=orders.id
        AND (b.suspended=1 OR b.pickup_until<=? OR s.verified<>1))
    LIMIT 1
  `).bind(hashed, c.get('shop'), now, now).first()
  if (!row) return fail(c, 409, 'pickup_unavailable')
  const items = await fetchPickupItems(c, row.id)
  const totalPaise = items.reduce((sum, item) => sum + Number(item.pricePaise || 0) * Number(item.quantity || 0), 0)
  return c.json({
    id: row.id,
    status: row.status,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    totalPaise,
    code: isShort ? raw.toUpperCase() : raw.toLowerCase(),
    items,
  })
})

app.post('/v1/merchant/pickups/redeem', async c => {
  const request = await json(c, z.object({ code: z.union([hex, shortCode]) }))
  if (!request.success) return fail(c, 400, 'invalid_pickup_code')
  const raw = request.data.code.trim()
  const isShort = raw.length === 6
  if (isShort) {
    const capped = await limit(c, 'BOOKING_LIMIT', `short:${c.get('shop')}`)
    if (capped) return capped
  }
  const now = Date.now()
  const hashed = isShort ? await shortCodeHash(c.get('shop'), raw) : await digest(raw)
  const column = isShort ? 'pickup_short_hash' : 'pickup_hash'
  const row = await db(c).prepare(`
    UPDATE orders SET status='collected'
    WHERE ${column}=? AND shop_id=? AND status='reserved' AND expires_at>?
      AND NOT EXISTS (SELECT 1 FROM order_items i JOIN batches b ON b.id=i.batch_id
        JOIN shops s ON s.id=b.shop_id WHERE i.order_id=orders.id
        AND (b.suspended=1 OR b.pickup_until<=? OR s.verified<>1))
    RETURNING id,status
  `).bind(hashed, c.get('shop'), now, now).first()
  if (!row) return fail(c, 409, 'pickup_unavailable')
  const { results: items } = await db(c).prepare(`
    SELECT i.batch_id AS batchId, p.name, i.quantity, b.stock AS remainingStock
    FROM order_items i
    JOIN batches b ON b.id=i.batch_id
    JOIN products p ON p.id=b.product_id
    WHERE i.order_id=?
    ORDER BY i.batch_id
  `).bind(row.id).all()
  return c.json({ ...row, items })
})

export { app }
export default {
  fetch: app.fetch,
  scheduled(_event, env, context) {
    const now = Date.now()
    context.waitUntil(
      expireOrders(env.DB, now)
        .then(() => env.DB.prepare('DELETE FROM account_sessions WHERE expires_at<=?').bind(now).run())
        .then(() => triggerHappyHourDrops(env.DB, now))
        .then(() => enqueueExpiryReminders(env.DB, now))
        .then(() => Promise.all([sendPendingPush(env, now), sendPendingDropAlerts(env, now), sendPendingPromoAlerts(env, now)])),
    )
    context.waitUntil(sendModerationAlerts(env))
  },
}
