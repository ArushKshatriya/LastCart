const windowMs = 60_000

export async function limit(c, bucket, identity) {
  const limiter = c.env[bucket]
  if (limiter && !(await limiter.limit({ key: identity })).success) {
    c.header('Retry-After', String(windowMs / 1000))
    return c.json({ error: 'rate_limited' }, 429)
  }
}

export function clientAddress(c) {
  return c.req.header('CF-Connecting-IP') ?? 'local'
}

export async function discoveryResponse(c, query, fetchDeals) {
  // Browsing can be briefly stale. Checkout always uses the authoritative database.
  if (!c.env.PUBLIC_CACHE || !globalThis.caches?.default) return c.json(await fetchDeals())
  const location = new URL(c.req.url)
  const entries = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => [key, Array.isArray(value) ? JSON.stringify(value) : String(value)])
    .sort(([a], [b]) => a.localeCompare(b))
  location.search = new URLSearchParams(entries).toString()
  const key = new Request(location.href)
  const hit = await caches.default.match(key).catch(() => null)
  if (hit) return hit
  const response = c.json(await fetchDeals(), 200, { 'Cache-Control': 'public, max-age=10' })
  c.executionCtx.waitUntil(caches.default.put(key, response.clone()).catch(() => {}))
  return response
}
