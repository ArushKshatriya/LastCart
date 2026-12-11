const normalize = value => String(value ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

export async function locateShopAddress(address, env, fetcher = fetch) {
  const query = [address.shopNumber, address.street, address.area, address.city, address.district, address.state, address.pin, 'India'].filter(Boolean).join(', ')
  const endpoint = (env.GEOCODER_URL || 'https://photon.komoot.io').replace(/\/$/, '')
  const params = new URLSearchParams({ q: query, limit: '5', lang: 'en' })
  try {
    const response = await fetcher(`${endpoint}/api/?${params}`, { signal: AbortSignal.timeout(5000) })
    if (!response.ok) return null
    const result = await response.json()
    for (const feature of result.features ?? []) {
      const { countrycode, postcode, street, name, type, housenumber } = feature.properties ?? {}
      if (!['in', 'ind'].includes(String(countrycode).toLowerCase()) || postcode !== address.pin) continue
      if (normalize(street || (type === 'street' ? name : '')) !== normalize(address.street)) continue
      if (housenumber && normalize(housenumber) !== normalize(address.shopNumber)) continue
      const [longitude, latitude] = feature.geometry?.coordinates ?? []
      if (Number.isFinite(latitude) && Number.isFinite(longitude) &&
          latitude >= 6 && latitude <= 38 && longitude >= 68 && longitude <= 98) return { latitude, longitude }
    }
  } catch {
    return null
  }
  return null
}
