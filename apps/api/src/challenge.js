export async function verifyApplicationChallenge(env, token) {
  if (!env.TURNSTILE_SECRET_KEY) return true
  if (!token || !env.TURNSTILE_HOSTNAME) return false
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET_KEY, response: token }),
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return false
    const verification = await response.json()
    return verification.success === true && verification.action === 'merchant_application'
      && verification.hostname === env.TURNSTILE_HOSTNAME
  } catch {
    return false
  }
}
