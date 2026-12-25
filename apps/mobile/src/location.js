import { inIndiaBounds } from '@lastcart/shared'
import * as Location from 'expo-location'

/**
 * Race a promise against a timeout cleanly.
 * @template T
 * @param {Promise<T>} promise
 * @param {number} ms
 * @returns {Promise<T>}
 */
function withTimeout(promise, ms) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('location_timeout')), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}

/**
 * Detect current coordinates reliably using high accuracy with a fast fallback
 * to last-known or balanced location so indoor devices do not hang.
 * @param {{ requestPermission?: boolean, requireIndia?: boolean, highTimeoutMs?: number, balancedTimeoutMs?: number }} [options]
 */
export async function detectCurrentLocation({
  requestPermission = true,
  requireIndia = false,
  highTimeoutMs = 6000,
  balancedTimeoutMs = 8000,
} = {}) {
  try {
    const perm = requestPermission
      ? await Location.requestForegroundPermissionsAsync()
      : await Location.getForegroundPermissionsAsync()
    if (!perm.granted) return { ok: false, reason: 'permission_denied' }

    const enabled = await Location.hasServicesEnabledAsync().catch(() => true)
    if (!enabled) return { ok: false, reason: 'services_off' }

    let position = null
    try {
      position = await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        highTimeoutMs,
      )
    } catch {
      position = await Location.getLastKnownPositionAsync({ maxAge: 300_000 }).catch(() => null)
      if (!position) {
        try {
          position = await withTimeout(
            Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
            balancedTimeoutMs,
          )
        } catch {
          position = null
        }
      }
    }

    const latitude = Number(position?.coords?.latitude)
    const longitude = Number(position?.coords?.longitude)
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return { ok: false, reason: 'failed' }
    }
    if (requireIndia && !inIndiaBounds(latitude, longitude)) {
      return { ok: false, reason: 'outside_india', latitude, longitude }
    }
    return {
      ok: true,
      latitude: Number(latitude.toFixed(6)),
      longitude: Number(longitude.toFixed(6)),
      accuracy: position?.coords?.accuracy ?? null,
    }
  } catch {
    return { ok: false, reason: 'failed' }
  }
}

export const indiaCityHubs = [
  { label: 'New Delhi', coordinates: [77.209, 28.6139] },
  { label: 'Mumbai', coordinates: [72.8777, 19.076] },
  { label: 'Bengaluru', coordinates: [77.5946, 12.9716] },
  { label: 'Pune', coordinates: [73.8567, 18.5204] },
  { label: 'Hyderabad', coordinates: [78.4867, 17.385] },
  { label: 'Chennai', coordinates: [80.2707, 13.0827] },
  { label: 'Kolkata', coordinates: [88.3639, 22.5726] },
  { label: 'Ahmedabad', coordinates: [72.5714, 23.0225] },
]

/**
 * Resolve a readable neighborhood + city label for given coordinates.
 * @param {number} latitude
 * @param {number} longitude
 */
export async function reverseLocatePlace(latitude, longitude) {
  try {
    const [osPlace] = await Location.reverseGeocodeAsync({ latitude, longitude }).catch(() => [])
    if (osPlace) {
      const area = osPlace.district || osPlace.name || osPlace.street || ''
      const city = osPlace.city || osPlace.subregion || osPlace.region || ''
      const parts = [...new Set([area, city].map(s => String(s ?? '').trim()).filter(Boolean))]
      if (parts.length) {
        return { label: parts.join(', '), area: area || city, city: city || area }
      }
    }
  } catch {}
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}&format=jsonv2&addressdetails=1`,
      { headers: { 'User-Agent': 'LastCart/1.0' } },
    )
    if (res.ok) {
      const data = await res.json().catch(() => null)
      const addr = data?.address ?? {}
      const area = addr.suburb || addr.neighbourhood || addr.residential || addr.road || ''
      const city = addr.city || addr.town || addr.state_district || addr.county || addr.state || ''
      const parts = [...new Set([area, city].map(s => String(s ?? '').trim()).filter(Boolean))]
      if (parts.length) {
        return { label: parts.join(', '), area: area || city, city: city || area }
      }
    }
  } catch {}
  return null
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)))
}

/**
 * Fetch nearby neighborhoods/suburbs around the user's coordinates so suggested
 * quick areas match wherever in India the user actually is.
 * @param {number} latitude
 * @param {number} longitude
 * @param {AbortSignal} [signal]
 */
export async function fetchSuggestedAreas(latitude, longitude, signal = undefined) {
  const info = await reverseLocatePlace(latitude, longitude)
  const queryText = info?.city || info?.area
  const results = []
  const seen = new Set()

  if (queryText) {
    const params = new URLSearchParams({
      q: queryText,
      lat: String(latitude),
      lon: String(longitude),
      limit: '12',
      lang: 'en',
    })
    const res = await fetch(`https://photon.komoot.io/api/?${params}`, { signal }).catch(() => null)
    const data = res?.ok ? await res.json().catch(() => null) : null
    for (const feature of data?.features ?? []) {
      const [lon, lat] = feature?.geometry?.coordinates ?? []
      const props = feature?.properties ?? {}
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
      if (haversineKm(latitude, longitude, lat, lon) > 35) continue
      const candidate = props.district || props.name || props.city || props.county
      const title = String(candidate ?? '').trim()
      if (!title || seen.has(title.toLowerCase())) continue
      seen.add(title.toLowerCase())
      const detail = props.city && props.city !== title ? `${title}, ${props.city}` : title
      results.push({ label: detail, shortLabel: title, coordinates: [lon, lat] })
      if (results.length >= 5) break
    }
  }

  if (results.length < 3) {
    // Supplement with closest pan-India hubs if local reverse/OSM hits are sparse
    const nearestHubs = [...indiaCityHubs]
      .sort((a, b) => haversineKm(latitude, longitude, a.coordinates[1], a.coordinates[0])
        - haversineKm(latitude, longitude, b.coordinates[1], b.coordinates[0]))
    for (const hub of nearestHubs) {
      if (seen.has(hub.label.toLowerCase())) continue
      seen.add(hub.label.toLowerCase())
      results.push({ label: hub.label, shortLabel: hub.label, coordinates: hub.coordinates })
      if (results.length >= 5) break
    }
  }

  return results
}
