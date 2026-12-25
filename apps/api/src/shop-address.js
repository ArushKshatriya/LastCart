import { inIndiaBounds, parseIndiaPinResponse } from '@lastcart/shared'

const normalize = value => String(value ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

export async function locateShopAddress(address, env, fetcher = fetch) {
  const query = [address.shopNumber, address.street, address.area, address.city, address.district, address.state, address.pin, 'India'].filter(Boolean).join(', ')
  const endpoint = (env?.GEOCODER_URL || 'https://photon.komoot.io').replace(/\/$/, '')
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
      if (inIndiaBounds(latitude, longitude)) return { latitude, longitude }
    }
  } catch {
    return null
  }
  return null
}

async function photonSearch(query, env, fetcher = fetch) {
  const endpoint = (env?.GEOCODER_URL || 'https://photon.komoot.io').replace(/\/$/, '')
  const params = new URLSearchParams({ q: query, limit: '5', lang: 'en' })
  try {
    const response = await fetcher(`${endpoint}/api/?${params}`, { signal: AbortSignal.timeout(5000) })
    if (!response.ok) return []
    const result = await response.json()
    return Array.isArray(result.features) ? result.features : []
  } catch {
    return []
  }
}

async function nominatimSearch(queryParams, fetcher = fetch) {
  const params = new URLSearchParams({
    ...queryParams,
    countrycodes: 'in',
    format: 'jsonv2',
    addressdetails: '1',
    limit: '5',
  })
  try {
    const response = await fetcher(`https://nominatim.openstreetmap.org/search?${params}`, {
      headers: { 'User-Agent': 'LastCart/1.0 (https://lastcart.arush-kshatriya.workers.dev)' },
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return []
    const result = await response.json()
    return Array.isArray(result) ? result : []
  } catch {
    return []
  }
}

export async function resolveShopLocation(address, env, fetcher = fetch) {
  if (address.latitude != null && address.longitude != null && inIndiaBounds(address.latitude, address.longitude)) {
    return { latitude: Number(address.latitude), longitude: Number(address.longitude), source: 'pin_drop' }
  }
  const exact = await locateShopAddress(address, env, fetcher)
  if (exact) return { ...exact, source: 'street' }

  const queries = [
    [address.area, address.city, address.pin, 'India'].filter(Boolean).join(', '),
    `${address.pin} India`,
  ]
  const expectedState = normalize(address.state)
  const expectedCity = normalize(address.city)
  const expectedDistrict = normalize(address.district)
  for (const query of [...new Set(queries)]) {
    const features = await photonSearch(query, env, fetcher)
    for (const feature of features) {
      const props = feature.properties ?? {}
      if (!['in', 'ind'].includes(String(props.countrycode).toLowerCase())) continue
      const [longitude, latitude] = feature.geometry?.coordinates ?? []
      if (!inIndiaBounds(latitude, longitude)) continue
      const featPin = String(props.postcode || (props.osm_value === 'postcode' ? props.name : '') || '').replace(/\s/g, '')
      const featState = normalize(props.state)
      const featCity = normalize(props.city || props.county || props.district)
      const matchesPin = featPin === address.pin
      const matchesAreaOrCity = (expectedState && featState === expectedState)
        && ((expectedCity && featCity.includes(expectedCity)) || (expectedDistrict && featCity.includes(expectedDistrict)))
      if (matchesPin || matchesAreaOrCity) return { latitude, longitude, source: 'pincode' }
    }
  }

  // Backup via India Post PIN lookup -> centroid search using resolved post office / district / state
  const pinInfo = await lookupIndiaPin(address.pin, env, fetcher)
  if (pinInfo?.latitude != null && pinInfo?.longitude != null) {
    return { latitude: pinInfo.latitude, longitude: pinInfo.longitude, source: 'pincode' }
  }
  if (pinInfo?.state) {
    const pinState = normalize(pinInfo.state)
    const fallbackQueries = [
      [pinInfo.areas?.[0], pinInfo.city, pinInfo.district, pinInfo.state, 'India'].filter(Boolean).join(', '),
      [pinInfo.district || pinInfo.city, pinInfo.state, 'India'].filter(Boolean).join(', '),
    ]
    for (const query of [...new Set(fallbackQueries)]) {
      const features = await photonSearch(query, env, fetcher)
      for (const feature of features) {
        const props = feature.properties ?? {}
        if (!['in', 'ind'].includes(String(props.countrycode).toLowerCase())) continue
        const [longitude, latitude] = feature.geometry?.coordinates ?? []
        if (!inIndiaBounds(latitude, longitude)) continue
        const featState = normalize(props.state)
        if (!featState || featState === pinState) return { latitude, longitude, source: 'pincode' }
      }
    }
  }
  if (!env?.GEOCODER_URL && address.pin) {
    const nomHits = await nominatimSearch({ postalcode: address.pin }, fetcher)
    for (const item of nomHits) {
      const latitude = Number(item?.lat)
      const longitude = Number(item?.lon)
      if (!inIndiaBounds(latitude, longitude)) continue
      const featState = normalize(item?.address?.state)
      if (!expectedState || !featState || featState === expectedState) {
        return { latitude, longitude, source: 'pincode' }
      }
    }
  }
  return null
}

export async function lookupIndiaPin(pin, env, fetcher = fetch) {
  if (!/^[1-9][0-9]{5}$/.test(String(pin ?? ''))) return null
  const [postalRes, photonFeatures] = await Promise.all([
    fetcher(`https://api.postalpincode.in/pincode/${encodeURIComponent(pin)}`, { signal: AbortSignal.timeout(5000) })
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null),
    photonSearch(`${pin} India`, env, fetcher),
  ])
  const hasPostcodeHit = photonFeatures.some(f => {
    const props = f?.properties ?? {}
    return ['in', 'ind'].includes(String(props.countrycode).toLowerCase())
      && (props.osm_value === 'postcode' || String(props.name ?? '').trim() === pin)
  })
  const nominatimResults = (!env?.GEOCODER_URL && !hasPostcodeHit)
    ? await nominatimSearch({ postalcode: pin }, fetcher)
    : []
  return parseIndiaPinResponse(pin, postalRes, photonFeatures, nominatimResults)
}
