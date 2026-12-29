import * as Linking from 'expo-linking'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { findDeals, parseIndiaPinResponse, rankSimilarDeals } from '@lastcart/shared'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { apiOrigin } from './config'
import { deals } from './demo'
import { googleAuth, isExpoGo } from './google-auth'
import { useShop } from './state'

export function resetAccountQueries(client) {
  useShop.getState().clearShopAddresses()
  for (const key of ['account', 'reservations', 'customer-stats', 'followed-shops', 'pickup-preferences', 'pickup-notifications', 'shop-applications', 'merchant-stock', 'merchant-billing', 'merchant-analytics', 'merchant-pickups']) {
    void client.resetQueries({ queryKey: [key] })
  }
}

const origin = apiOrigin
export const connected = Boolean(origin)

function nativeAuthOrigin() {
  if (Platform.OS === 'web') return null
  if (!isExpoGo) return 'lastcart://'
  try {
    const url = Linking.createURL('')
    if (url && (origin?.startsWith('http://') || /^exp:\/\/(localhost|127\.0\.0\.1|10\.|192\.168\.)/i.test(url))) {
      return url
    }
  } catch {}
  return origin?.startsWith('http://') ? 'exp://localhost:8081' : null
}

const expoOrigin = nativeAuthOrigin()

async function storeGet(key) {
  if (Platform.OS === 'web') {
    try {
      return typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem(key) : null
    } catch {
      return null
    }
  }
  return SecureStore.getItemAsync(key)
}

async function storeSet(key, value) {
  if (Platform.OS === 'web') {
    try {
      if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(key, value)
    } catch {}
    return
  }
  await SecureStore.setItemAsync(key, value)
}

async function storeDelete(key) {
  if (Platform.OS === 'web') {
    try {
      if (typeof window !== 'undefined' && window.localStorage) window.localStorage.removeItem(key)
    } catch {}
    return
  }
  await SecureStore.deleteItemAsync(key)
}

async function readStoredJson(key) {
  const raw = await storeGet(key)
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    await storeDelete(key).catch(() => {})
    return null
  }
}

/**
 * @typedef {Object} CallOptions
 * @property {string} [token]
 * @property {string} [cookie]
 * @property {string} [key]
 * @property {string} [shopId]
 * @property {unknown} [body]
 * @property {string} [method]
 * @property {AbortSignal} [signal]
 * @property {boolean} [includeToken]
 */

/** @param {string} path @param {CallOptions} [options] @returns {Promise<any>} */
async function call(path, { token, cookie, key, shopId, body, method = 'GET', signal, includeToken = false } = {}) {
  if (!origin) throw new Error('api_not_configured')
  const sendExpoOrigin = expoOrigin && path.startsWith('/api/auth/')
  let response
  try {
    response = await fetch(origin + path, {
      method,
      credentials: 'omit',
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(cookie && { Cookie: cookie, 'X-LastCart-Session': '1' }),
        ...(sendExpoOrigin && { 'expo-origin': expoOrigin }),
        ...(key && { 'Idempotency-Key': key }),
        ...(shopId && { 'X-LastCart-Shop': shopId }),
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
      signal,
    })
  } catch (err) {
    /** @type {Error & { status?: number }} */
    const netErr = new Error(/** @type {{ name?: string } | null} */ (err)?.name === 'AbortError' ? 'aborted' : 'network_error')
    netErr.status = 0
    throw netErr
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    /** @type {Error & { status?: number, category?: string }} */
    const error = new Error(data?.code || data?.error || 'request_failed')
    error.status = response.status
    if (typeof data?.category === 'string') error.category = data.category
    throw error
  }
  return includeToken ? { data, token: response.headers.get('set-auth-token') } : data
}

let pendingSession
function session() {
  if (!pendingSession) {
    pendingSession = (async () => {
      const account = await loadAccount()
      if (account) return accountHeaders(account)
      const existing = await readStoredJson('lastcart-session')
      if (existing?.origin === origin && existing.expiresAt > Date.now()) return { token: existing.token }
      const guest = await call('/v1/sessions/guest', { method: 'POST' })
      await storeSet('lastcart-session', JSON.stringify({ ...guest, origin }))
      return { token: guest.token }
    })().finally(() => { pendingSession = undefined })
  }
  return pendingSession
}

/** @param {unknown} error */
const errorStatus = error => /** @type {{ status?: number } | null} */ (error)?.status

async function clearStoredAccount(account) {
  await storeDelete('lastcart-account').catch(() => {})
  if (account?.provider === 'google') await googleAuth?.signOut().catch(() => {})
}

async function customerCall(path, options = {}) {
  const account = await loadAccount()
  if (account) {
    try {
      return await call(path, { ...accountHeaders(account), ...options })
    } catch (error) {
      if (errorStatus(error) === 401) await clearStoredAccount(account)
      throw error
    }
  }
  const guest = await session()
  try {
    return await call(path, { ...guest, ...options })
  } catch (error) {
    if (errorStatus(error) !== 401) throw error
    await storeDelete('lastcart-session').catch(() => {})
    return call(path, { ...(await session()), ...options })
  }
}

/**
 * @param {string} locality
 * @param {string} [category]
 * @param {string} [query]
 * @param {{ sort?: string, maxDistance?: number, minDiscount?: number, discounted?: boolean, listingKind?: string, dietary?: string[] }} [filters]
 * @param {string} [shopId]
 * @param {[number, number]} [center]
 */
export function useDeals(locality, category = 'All', query = '', filters = { sort: 'nearby', maxDistance: Infinity, minDiscount: 0 }, shopId = undefined, center = undefined) {
  return useInfiniteQuery({
    queryKey: ['deals', locality, category, query, filters.sort, String(filters.maxDistance), filters.minDiscount, filters.discounted, filters.listingKind, (filters.dietary ?? []).join(','), shopId, center],
    refetchInterval: connected ? 30_000 : false,
    initialPageParam: null,
    getNextPageParam: page => page.nextCursor ?? undefined,
    queryFn: ({ pageParam, signal }) => {
      if (!connected) {
        const filtered = findDeals(deals, { locality, category, query, ...filters })
        return { items: filters.listingKind ? filtered.filter(item => (item.listingKind ?? 'item') === filters.listingKind) : filtered }
      }
      const params = new URLSearchParams({ locality, q: query.trim().slice(0, 100), sort: filters.sort, minDiscount: String(filters.minDiscount) })
      if (filters.discounted) params.set('discounted', '1')
      if (filters.listingKind) params.set('listingKind', filters.listingKind)
      if (filters.dietary?.length) params.set('dietary', filters.dietary.join(','))
      if (shopId) params.set('shopId', shopId)
      if (category !== 'All') params.set('category', category)
      if (Number.isFinite(filters.maxDistance)) params.set('radius', String(filters.maxDistance))
      if (pageParam) params.set('cursor', pageParam)
      if (center) return call('/v1/deals/nearby', {
        method: 'POST', signal, body: {
          ...Object.fromEntries(params),
          latitude: center[1], longitude: center[0],
          radius: Number.isFinite(filters.maxDistance) ? Math.min(25, Math.max(0.1, filters.maxDistance)) : 25,
        },
      })
      return call(`/v1/deals?${params}`, { signal })
    },
  })
}

export function useSavedDeals(ids) {
  return useQuery({
    queryKey: ['saved-deals', ids],
    enabled: connected && ids.length > 0,
    refetchInterval: 30_000,
    queryFn: async ({ signal }) => {
      const groups = Array.from({ length: Math.ceil(ids.length / 50) }, (_, index) => ids.slice(index * 50, (index + 1) * 50))
      const pages = await Promise.all(groups.map(group => call('/v1/deals/saved', { method: 'POST', body: { ids: group }, signal })))
      const byId = new Map(pages.flatMap(page => page.items).map(item => [item.id, item]))
      return ids.flatMap(id => byId.get(id) ?? [])
    },
  })
}

export function useDeal(id) {
  return useQuery({
    queryKey: ['deal', id],
    enabled: Boolean(id),
    queryFn: async ({ signal }) => {
      if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(id)) return null
      if (!connected) return deals.find(item => item.id === id) ?? null
      const page = await call('/v1/deals/saved', { method: 'POST', body: { ids: [id] }, signal })
      return page.items?.[0] ?? null
    },
  })
}

export function useRelatedDeals(deal) {
  const id = deal?.id
  return useQuery({
    queryKey: ['related-deals', id],
    enabled: Boolean(id),
    queryFn: async ({ signal }) => {
      if (!deal) return { moreFromStore: [], similarItems: [], engine: 'semantic-food-taxonomy' }
      if (!connected || String(id).startsWith('demo-')) {
        const moreFromStore = deals.filter(item =>
          item.id !== id && item.shop === deal.shop && item.locality === deal.locality,
        )
        const similarItems = rankSimilarDeals(deal, deals.filter(item => item.locality === deal.locality), { limit: 8 })
        return { moreFromStore, similarItems, engine: 'semantic-food-taxonomy' }
      }
      return call(`/v1/deals/${encodeURIComponent(id)}/related`, { signal })
    },
  })
}

export function useNearbyShops(center, radius) {
  const [longitude, latitude] = center
  return useQuery({
    queryKey: ['nearby-shops', latitude, longitude, radius],
    refetchInterval: 30_000,
    enabled: connected,
    queryFn: ({ signal }) => call('/v1/shops/nearby', {
      method: 'POST', body: { latitude, longitude, radius }, signal,
    }),
  })
}

export async function reserveOrder(shopId, items, idempotencyKey) {
  return customerCall('/v1/reservations', {
    method: 'POST',
    key: idempotencyKey,
    body: { shopId, items },
  })
}

export async function shopSummary(shopId) {
  return call(`/v1/shops/${encodeURIComponent(shopId)}`)
}

export function useShopSummary(shopId) {
  return useQuery({
    queryKey: ['shop-summary', shopId],
    enabled: connected && Boolean(shopId),
    queryFn: () => shopSummary(shopId),
  })
}

export function useFollowedShops() {
  return useQuery({
    queryKey: ['followed-shops'],
    enabled: connected,
    queryFn: followedShops,
  })
}

export async function cravingAlerts() {
  return customerCall('/v1/customer/cravings')
}

export function useCravingAlerts() {
  return useQuery({
    queryKey: ['craving-alerts'],
    enabled: connected,
    queryFn: cravingAlerts,
  })
}

export async function saveCravingAlert(body) {
  return customerCall('/v1/customer/cravings', { method: 'POST', body })
}

export async function deleteCravingAlert(id) {
  return customerCall(`/v1/customer/cravings/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function uploadBatchImage(shopId, batchId, uri) {
  if (!origin) throw new Error('api_not_configured')
  const account = await loadAccount()
  if (!account) throw Object.assign(new Error('sign_in_required'), { status: 401 })
  let uploadBody = null
  let contentType = uri.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg'
  if (fsMod?.File) {
    try {
      const bytes = await new fsMod.File(uri).bytes()
      if (bytes.byteLength > 2_000_000) throw new Error('image_too_large')
      uploadBody = bytes.buffer
    } catch (err) {
      if (err instanceof Error && err.message === 'image_too_large') throw err
    }
  }
  if (!uploadBody) {
    const fileResponse = await fetch(uri)
    const blob = await fileResponse.blob()
    if (blob.size > 2_000_000) throw new Error('image_too_large')
    contentType = blob.type || contentType
    uploadBody = blob
  }
  const auth = accountHeaders(account)
  const response = await fetch(`${origin}/v1/merchant/batches/${encodeURIComponent(batchId)}/image`, {
    method: 'PUT',
    credentials: 'omit',
    headers: {
      ...(auth.token && { Authorization: `Bearer ${auth.token}` }),
      ...(auth.cookie && { Cookie: auth.cookie, 'X-LastCart-Session': '1' }),
      'X-LastCart-Shop': shopId,
      'Content-Type': contentType,
    },
    body: uploadBody,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 401) await clearStoredAccount(account)
    /** @type {Error & { status?: number, reason?: string, fallbackSvg?: boolean }} */
    const error = new Error(data?.code || data?.error || 'image_upload_failed')
    error.status = response.status
    if (typeof data?.reason === 'string') error.reason = data.reason
    if (data?.fallbackSvg) error.fallbackSvg = true
    throw error
  }
  return data
}

export async function reservations() {
  return customerCall('/v1/reservations')
}

export async function reservation(id) {
  return customerCall(`/v1/reservations/${encodeURIComponent(id)}`)
}

export async function customerStats() {
  return customerCall('/v1/customer/stats')
}

export async function cancelOrder(id) {
  return customerCall(`/v1/reservations/${encodeURIComponent(id)}/cancel`, { method: 'POST' })
}

export async function rateOrder(id, thumb, tags) {
  return customerCall(`/v1/reservations/${encodeURIComponent(id)}/rating`, {
    method: 'POST', body: { thumb, tags },
  })
}

export const imageUrl = path => origin && path ? origin + path : undefined

export async function pickupPreferences() {
  return customerCall('/v1/customer/preferences')
}

export async function updatePickupPreferences(updates) {
  const body = typeof updates === 'boolean' ? { pickupUpdates: updates } : updates
  return customerCall('/v1/customer/preferences', { method: 'PATCH', body })
}

export async function followedShops() {
  return customerCall('/v1/customer/follows')
}

export async function followShop(shopId, location) {
  return customerCall(`/v1/customer/follows/${encodeURIComponent(shopId)}`, {
    method: 'PUT', body: location ?? {},
  })
}

export async function unfollowShop(shopId) {
  return customerCall(`/v1/customer/follows/${encodeURIComponent(shopId)}`, {
    method: 'DELETE',
  })
}

export async function pickupNotifications() {
  return customerCall('/v1/customer/notifications')
}

export async function liveAlerts() {
  return customerCall('/v1/customer/live-alerts')
}

export async function reportListing(batchId, reason, details, target) {
  return customerCall('/v1/customer/reports', { method: 'POST', body: { batchId, reason, details, target } })
}

async function loadAccount() {
  const account = await readStoredJson('lastcart-account')
  if (account?.origin !== origin) return null
  if (account?.provider === 'google' && !googleAuth?.getCookie()?.includes('session_token=')) return null
  return account || null
}

function accountHeaders(account) {
  return account.provider === 'google' ? { cookie: googleAuth?.getCookie() ?? '' } : { token: account.token }
}

export async function signInWithGoogle() {
  if (!googleAuth) throw new Error('google_native_build_required')
  const before = googleAuth.getCookie() ?? ''
  const result = await googleAuth.signIn.social({ provider: 'google', callbackURL: '/welcome' })
  if (result?.error) throw new Error(result.error.code || 'google_sign_in_failed')
  const cookie = googleAuth.getCookie() ?? ''
  if (cookie === before || !cookie.includes('session_token=')) return null
  const profile = await call('/v1/customer/account', { cookie })
  if (!profile.email) throw new Error('account_token_missing')
  await unregisterDevice().catch(() => {})
  const account = {
    email: profile.email,
    name: profile.name ?? null,
    phone: profile.phone ?? null,
    profileCompleted: Boolean(profile.profileCompleted),
    provider: 'google',
    origin,
  }
  await storeSet('lastcart-account', JSON.stringify(account))
  return account
}

export async function completeProfile(body) {
  const account = await loadAccount()
  if (!account) throw Object.assign(new Error('sign_in_required'), { status: 401 })
  const updated = await call('/v1/customer/profile', { ...accountHeaders(account), method: 'PUT', body })
  const next = {
    ...account,
    name: updated.name ?? account.name,
    phone: updated.phone ?? account.phone,
    profileCompleted: true,
  }
  await storeSet('lastcart-account', JSON.stringify(next))
  return next
}

export async function merchantApplications() {
  return customerCall('/v1/customer/merchant-application')
}

export async function lookupPin(rawPin) {
  const pin = String(rawPin ?? '').replace(/\s/g, '')
  if (!/^[1-9][0-9]{5}$/.test(pin)) return null
  if (connected) {
    try {
      const serverData = await call(`/v1/pincode/${encodeURIComponent(pin)}`)
      if (serverData?.pin) return serverData
    } catch {}
  }
  const [postalRes, photonRes, nomRes] = await Promise.all([
    fetch(`https://api.postalpincode.in/pincode/${encodeURIComponent(pin)}`).then(r => (r.ok ? r.json() : null)).catch(() => null),
    fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(pin + ' India')}&limit=5&lang=en`).then(r => (r.ok ? r.json() : null)).catch(() => null),
    fetch(`https://nominatim.openstreetmap.org/search?postalcode=${encodeURIComponent(pin)}&countrycodes=in&format=jsonv2&addressdetails=1&limit=3`, {
      headers: { 'User-Agent': 'LastCart/1.0' },
    }).then(r => (r.ok ? r.json() : null)).catch(() => null),
  ])
  return parseIndiaPinResponse(pin, postalRes, photonRes?.features ?? [], Array.isArray(nomRes) ? nomRes : [])
}

export const registerShop = async body => customerCall('/v1/customer/merchant-application', {
  method: 'POST', body,
})
export const shopRequest = async (shopId, path, options) => {
  const account = await loadAccount()
  if (!account) throw Object.assign(new Error('sign_in_required'), { status: 401 })
  try {
    return await call('/v1/merchant' + path, { ...accountHeaders(account), ...options, shopId })
  } catch (error) {
    if (errorStatus(error) === 401) await clearStoredAccount(account)
    throw error
  }
}

export const createBillingCheckout = (shopId, plan, returnUrl = undefined) => shopRequest(shopId, '/billing/checkout-session', {
  method: 'POST',
  body: { plan, ...(returnUrl ? { returnUrl } : {}) },
})

export const createBillingPortal = (shopId, returnUrl = undefined) => shopRequest(shopId, '/billing/portal-session', {
  method: 'POST',
  body: { ...(returnUrl ? { returnUrl } : {}) },
})

let fsMod = null
try { fsMod = require('expo-file-system') } catch {}

export async function parseVoiceListing(shopId, { audioUri = '', transcript = '', mode = 'listing' } = {}) {
  const cleanText = String(transcript ?? '').trim()
  if (cleanText && !audioUri) {
    return shopRequest(shopId, '/voice-parse', {
      method: 'POST',
      body: { transcript: cleanText, ...(mode !== 'listing' ? { mode } : {}) },
    })
  }
  if (!audioUri) throw new Error('voice_audio_empty')
  let audioBase64 = ''
  if (fsMod?.File) {
    try {
      audioBase64 = await new fsMod.File(audioUri).base64()
    } catch {}
  }
  if (!audioBase64) {
    const fileResponse = await fetch(audioUri)
    const blob = await fileResponse.blob()
    if (blob.size > 2_800_000) throw new Error('request_too_large')
    if (typeof FileReader !== 'undefined') {
      audioBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onloadend = () => {
          const out = String(reader.result ?? '')
          const comma = out.indexOf(',')
          resolve(comma >= 0 ? out.slice(comma + 1) : '')
        }
        reader.onerror = () => reject(new Error('voice_audio_empty'))
        reader.readAsDataURL(blob)
      })
    }
  }
  if (!audioBase64 || audioBase64.length < 64) throw new Error('voice_audio_empty')
  if (audioBase64.length > 3_750_000) throw new Error('request_too_large')
  return shopRequest(shopId, '/voice-parse', {
    method: 'POST',
    body: { audioBase64, ...(mode !== 'listing' ? { mode } : {}) },
  })
}

export const capabilities = () => call('/v1/capabilities')
export async function currentAccount() {
  const account = await loadAccount()
  if (!account) return null
  if (!connected) return account
  try {
    const profile = await call('/v1/customer/account', accountHeaders(account))
    if (profile?.email) {
      const next = {
        ...account,
        name: profile.name ?? account.name,
        phone: profile.phone ?? account.phone,
        profileCompleted: Boolean(profile.profileCompleted),
      }
      if (next.name !== account.name || next.phone !== account.phone || next.profileCompleted !== account.profileCompleted) {
        await storeSet('lastcart-account', JSON.stringify(next))
      }
      return next
    }
  } catch (error) {
    const status = errorStatus(error)
    if (status !== 401 && status !== 403) return account
  }
  await clearStoredAccount(account)
  return null
}
export async function signUp(email, password, name, firebase = false) {
  if (firebase) return call('/v1/auth/firebase/sign-up', { method: 'POST', body: { email, password, name } })
  return call('/api/auth/sign-up/email', { method: 'POST', body: { email, password, name, callbackURL: origin + '/account/verified' } })
}
export async function signIn(email, password, firebase = false) {
  const path = firebase ? '/v1/auth/firebase/sign-in' : '/api/auth/sign-in/email'
  const { data, token } = await call(path, { method: 'POST', includeToken: true, body: { email, password } })
  if (!token) throw new Error('account_token_missing')
  await unregisterDevice().catch(() => {})
  const account = {
    email: data.user.email,
    name: data.user.name,
    token,
    provider: firebase || token.startsWith('fb_') ? 'firebase' : 'email',
    origin,
  }
  await storeSet('lastcart-account', JSON.stringify(account))
  return account
}
export async function signOut() {
  const account = await loadAccount()
  if (!account) return
  await unregisterDevice().catch(() => {})
  try {
    if (account.provider === 'google') {
      await googleAuth.signOut()
    } else if (account.provider === 'firebase' || account.token?.startsWith('fb_')) {
      await call('/v1/auth/firebase/sign-out', { token: account.token, method: 'POST' })
    } else {
      await call('/api/auth/sign-out', { token: account.token, method: 'POST' })
    }
  } catch (error) {
    if (errorStatus(error) !== 401) throw error
  } finally {
    await storeDelete('lastcart-account')
  }
}
export const sendReset = (email, firebase = false) => firebase
  ? call('/v1/auth/firebase/reset-password', { method: 'POST', body: { email } })
  : call('/api/auth/request-password-reset', { method: 'POST', body: { email, redirectTo: origin + '/account/reset' } })
export const resendVerification = (email, password = '', firebase = false) => firebase
  ? call('/v1/auth/firebase/resend-verification', { method: 'POST', body: { email, password } })
  : call('/api/auth/send-verification-email', { method: 'POST', body: { email, callbackURL: origin + '/account/verified' } })

export async function changePassword(currentPassword, newPassword) {
  const account = await loadAccount()
  if (!account) throw new Error('sign_in_required')
  if (account.provider === 'firebase' || account.token?.startsWith('fb_')) {
    return call('/v1/auth/firebase/change-password', {
      ...accountHeaders(account),
      method: 'POST',
      body: { currentPassword, newPassword },
    })
  }
  return call('/api/auth/change-password', {
    ...accountHeaders(account),
    method: 'POST',
    body: { currentPassword, newPassword, revokeOtherSessions: true },
  })
}

export async function registerDevice(token) {
  await customerCall('/v1/customer/push-device', { method: 'PUT', body: { token } })
  await storeSet('lastcart-push-device', token)
}
export async function unregisterDevice() {
  const token = await storeGet('lastcart-push-device')
  if (!token) return
  try {
    await customerCall('/v1/customer/push-device', { method: 'DELETE', body: { token } })
  } catch (error) {
    if (/** @type {{ status?: number }} */ (error)?.status !== 401) throw error
  }
  await storeDelete('lastcart-push-device')
}

export async function deleteAccount(password) {
  const account = await loadAccount()
  if (!account) throw new Error('sign_in_required')
  if (account.provider === 'google') {
    await call('/v1/customer/account', { ...accountHeaders(account), method: 'DELETE', body: { confirm: 'DELETE' } })
    await googleAuth?.signOut().catch(() => {})
  } else if (account.provider === 'firebase' || account.token?.startsWith('fb_')) {
    await call('/v1/auth/firebase/delete-user', { ...accountHeaders(account), method: 'POST', body: { password } })
  } else {
    await call('/api/auth/delete-user', { ...accountHeaders(account), method: 'POST', body: { password } })
  }
  await Promise.all([
    storeDelete('lastcart-account'),
    storeDelete('lastcart-session'),
    storeDelete('lastcart-push-device'),
  ])
}
