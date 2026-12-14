const productionOrigin = 'https://lastcart.arush-kshatriya.workers.dev'
const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim()

function resolveOrigin() {
  if (configuredUrl) {
    try {
      const url = new URL(configuredUrl)
      if (url.protocol === 'https:' || (__DEV__ && url.protocol === 'http:')) return url.origin
    } catch {}
  }
  return productionOrigin
}

export const apiOrigin = resolveOrigin()
