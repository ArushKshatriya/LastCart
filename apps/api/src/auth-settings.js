export function authSettings(env) {
  let origin
  try {
    const url = new URL(env.BETTER_AUTH_URL)
    if (url.protocol === 'https:' || url.protocol === 'http:') origin = url.origin
  } catch {}
  const configured = Boolean(origin && typeof env.BETTER_AUTH_SECRET === 'string' && env.BETTER_AUTH_SECRET.length >= 32)
  const emailProvider = env.BREVO_API_KEY && env.BREVO_SENDER_EMAIL ? 'brevo'
    : env.RESEND_API_KEY && env.AUTH_EMAIL_FROM ? 'resend' : null
  const firebase = Boolean(configured && env.FIREBASE_WEB_API_KEY)
  const email = Boolean(configured && (emailProvider || firebase))
  const google = Boolean(configured && origin.startsWith('https:') && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
  return { origin, email, emailProvider, firebase, google, accounts: email || google }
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
