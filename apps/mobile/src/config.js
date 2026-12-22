export const DEFAULT_API_ORIGIN = 'https://lastcart.arush-kshatriya.workers.dev'

const isDev = typeof __DEV__ === 'boolean' && __DEV__
const localHosts = new Set(['localhost', '127.0.0.1', '10.0.2.2'])

export function safeOrigin(raw) {
  try {
    const url = new URL(raw)
    if (url.protocol === 'https:') return url.origin
    if (url.protocol === 'http:' && (isDev || localHosts.has(url.hostname))) return url.origin
  } catch {}
  return null
}

const configured = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/$/, '')
export const apiOrigin = configured && safeOrigin(configured) ? configured : null
export const publicBaseOrigin = apiOrigin ? safeOrigin(apiOrigin) : DEFAULT_API_ORIGIN
export const termsUrl = `${publicBaseOrigin}/terms`
