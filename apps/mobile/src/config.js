export const DEFAULT_API_ORIGIN = 'https://lastcart.arush-kshatriya.workers.dev'

const isDev = typeof __DEV__ === 'boolean' && __DEV__

/**
 * Validates an API origin URL. Production builds strictly allow HTTPS only and reject embedded credentials.
 * @param {string | undefined} raw
 * @param {boolean} [devMode]
 */
export function safeOrigin(raw, devMode = isDev) {
  try {
    const url = new URL(String(raw ?? ''))
    if (url.username || url.password) return null
    if (url.protocol === 'https:') return url.origin
    if (devMode && url.protocol === 'http:') return url.origin
  } catch {}
  return null
}

/**
 * Resolves runtime API origins. Release builds never fall back to demo mode or cleartext HTTP.
 * @param {{ rawUrl?: string, devMode?: boolean }} [options]
 */
export function resolveApiConfig({ rawUrl = process.env.EXPO_PUBLIC_API_URL, devMode = isDev } = {}) {
  const configured = rawUrl?.trim().replace(/\/$/, '')
  if (devMode && configured?.toLowerCase() === 'demo') {
    return {
      apiOrigin: null,
      publicBaseOrigin: DEFAULT_API_ORIGIN,
      termsUrl: `${DEFAULT_API_ORIGIN}/terms`,
      privacyUrl: `${DEFAULT_API_ORIGIN}/privacy`,
      billingUrl: `${DEFAULT_API_ORIGIN}/billing`,
    }
  }
  const validated = configured ? safeOrigin(configured, devMode) : null
  const apiOrigin = validated ?? DEFAULT_API_ORIGIN
  return {
    apiOrigin,
    publicBaseOrigin: apiOrigin,
    termsUrl: `${apiOrigin}/terms`,
    privacyUrl: `${apiOrigin}/privacy`,
    billingUrl: `${apiOrigin}/billing`,
  }
}

export const { apiOrigin, publicBaseOrigin, termsUrl, privacyUrl, billingUrl } = resolveApiConfig()
