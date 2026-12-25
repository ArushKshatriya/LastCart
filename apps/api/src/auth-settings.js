export function authSettings(env) {
  let origin
  try {
    const url = new URL(env.BETTER_AUTH_URL)
    if (url.protocol === 'https:' || url.protocol === 'http:') origin = url.origin
  } catch {}
  const configured = Boolean(origin && typeof env.BETTER_AUTH_SECRET === 'string' && env.BETTER_AUTH_SECRET.length >= 32)
  const resendEmail = Boolean(configured && env.RESEND_API_KEY && env.AUTH_EMAIL_FROM)
  const firebaseEmail = Boolean(env.FIREBASE_WEB_API_KEY)
  const email = resendEmail || firebaseEmail
  const google = Boolean(configured && origin.startsWith('https:') && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
  return { origin, email, resendEmail, firebaseEmail, google, accounts: email || google }
}

export function accountRequestHeaders(request, origin) {
  const headers = new Headers(request.headers)
  if (headers.has('Authorization')) {
    headers.delete('Cookie')
    return headers
  }
  const suppliedOrigin = headers.get('Origin')
  const sameSite = headers.get('Sec-Fetch-Site') !== 'cross-site'
  if (headers.has('Cookie') && headers.get('X-LastCart-Session') === '1' && sameSite
    && (!suppliedOrigin || suppliedOrigin === origin)) return headers
  return null
}
