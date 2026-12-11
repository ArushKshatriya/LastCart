import * as SecureStore from 'expo-secure-store'
import { findDeals } from '@lastcart/shared'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { deals } from './demo'
import { googleAuth } from './google-auth'

const origin = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '')
export const connected = Boolean(origin)

async function call(path, { token, cookie, key, shopId, body, method = 'GET', signal, includeToken = false } = {}) {
  if (!origin) throw new Error('api_not_configured')
  const response = await fetch(origin + path, {
    method,
    credentials: 'omit',
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(cookie && { Cookie: cookie, 'X-LastCart-Session': '1' }),
      ...(key && { 'Idempotency-Key': key }),
      ...(shopId && { 'X-LastCart-Shop': shopId }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
    signal,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const error = new Error(data?.code || data?.error || 'request_failed')
    error.status = response.status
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
      const stored = await SecureStore.getItemAsync('lastcart-session')
      const existing = stored && JSON.parse(stored)
      if (existing?.origin === origin && existing.expiresAt > Date.now()) return { token: existing.token }
      const guest = await call('/v1/sessions/guest', { method: 'POST' })
      await SecureStore.setItemAsync('lastcart-session', JSON.stringify({ ...guest, origin }))
      return { token: guest.token }
    })().finally(() => { pendingSession = undefined })
  }
  return pendingSession
}

export function useDeals(locality, category = 'All', query = '', filters = { sort: 'nearby', maxDistance: Infinity, minDiscount: 0 }, shopId, center) {
  return useInfiniteQuery({
    queryKey: ['deals', locality, category, query, filters.sort, String(filters.maxDistance), filters.minDiscount, filters.discounted, shopId, center],
    refetchInterval: connected ? 30_000 : false,
    initialPageParam: null,
    getNextPageParam: page => page.nextCursor ?? undefined,
    queryFn: ({ pageParam, signal }) => {
      if (!connected) return { items: center ? [] : findDeals(deals, { locality, category, query, ...filters }) }
      const params = new URLSearchParams({ locality, q: query.trim().slice(0, 100), sort: filters.sort, minDiscount: String(filters.minDiscount) })
      if (filters.discounted) params.set('discounted', '1')
      if (shopId) params.set('shopId', shopId)
      if (category !== 'All') params.set('category', category)
      if (Number.isFinite(filters.maxDistance)) params.set('radius', String(filters.maxDistance))
      if (pageParam) params.set('cursor', pageParam)
      if (center) return call('/v1/deals/nearby', {
        method: 'POST', signal, body: {
          ...Object.fromEntries(params),
          latitude: center[1], longitude: center[0], radius: filters.maxDistance,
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

export async function reservations() {
  return call('/v1/reservations', { ...(await session()) })
}

export async function cancelOrder(id) {
  return call(`/v1/reservations/${id}/cancel`, { ...(await session()), method: 'POST' })
}

export const imageUrl = path => origin && path ? origin + path : undefined

export async function pickupPreferences() {
  return call('/v1/customer/preferences', { ...(await session()) })
}

export async function updatePickupPreferences(pickupUpdates) {
  return call('/v1/customer/preferences', { ...(await session()), method: 'PATCH', body: { pickupUpdates } })
}

export async function pickupNotifications() {
  return call('/v1/customer/notifications', { ...(await session()) })
}

export async function reportListing(batchId, reason, details, target) {
  return call('/v1/customer/reports', { ...(await session()), method: 'POST', body: { batchId, reason, details, target } })
}

async function loadAccount() {
  const value = await SecureStore.getItemAsync('lastcart-account')
  const account = value && JSON.parse(value)
  if (account?.origin !== origin) return null
  if (account?.provider === 'google' && !googleAuth?.getCookie().includes('session_token=')) return null
  return account || null
}

function accountHeaders(account) {
  return account.provider === 'google' ? { cookie: googleAuth.getCookie() } : { token: account.token }
}

export async function signInWithGoogle() {
  if (!googleAuth) throw new Error('google_native_build_required')
  const before = googleAuth.getCookie()
  const result = await googleAuth.signIn.social({ provider: 'google', callbackURL: '/welcome' })
  if (result?.error) throw new Error(result.error.code || 'google_sign_in_failed')
  const cookie = googleAuth.getCookie()
  if (cookie === before || !cookie.includes('session_token=')) return null
  const profile = await call('/v1/customer/account', { cookie })
  if (!profile.email) throw new Error('account_token_missing')
  await unregisterDevice()
  const account = { email: profile.email, provider: 'google', origin }
  await SecureStore.setItemAsync('lastcart-account', JSON.stringify(account))
  return account
}

export async function merchantApplications() {
  return call('/v1/customer/merchant-application', await session())
}

export const registerShop = async body => call('/v1/customer/merchant-application', {
  ...(await session()), method: 'POST', body,
})
export const shopRequest = async (shopId, path, options) => call('/v1/merchant' + path, {
  ...(await session()), ...options, shopId,
})

export const capabilities = () => call('/v1/capabilities')
export const currentAccount = () => loadAccount()
export async function signUp(email, password, name) {
  await call('/api/auth/sign-up/email', { method: 'POST', body: { email, password, name, callbackURL: origin + '/account/verified' } })
}
export async function signIn(email, password) {
  const { data, token } = await call('/api/auth/sign-in/email', { method: 'POST', includeToken: true, body: { email, password } })
  if (!token) throw new Error('account_token_missing')
  await unregisterDevice()
  const account = { email: data.user.email, name: data.user.name, token, origin }
  await SecureStore.setItemAsync('lastcart-account', JSON.stringify(account))
  return account
}
export async function signOut() {
  const account = await loadAccount()
  if (!account) return
  await unregisterDevice()
  try {
    if (account.provider === 'google') {
      await googleAuth.signOut()
    } else {
      await call('/api/auth/sign-out', { token: account.token, method: 'POST' })
    }
  } finally {
    await SecureStore.deleteItemAsync('lastcart-account')
  }
}
export const sendReset = email => call('/api/auth/request-password-reset', {
  method: 'POST', body: { email, redirectTo: origin + '/account/reset' },
})
export const resendVerification = email => call('/api/auth/send-verification-email', { method: 'POST', body: { email, callbackURL: origin + '/account/verified' } })
export const merchantUrl = () => origin && origin + '/merchant'

export async function registerDevice(token) {
  await call('/v1/customer/push-device', { ...(await session()), method: 'PUT', body: { token } })
  await SecureStore.setItemAsync('lastcart-push-device', token)
}
export async function unregisterDevice() {
  const token = await SecureStore.getItemAsync('lastcart-push-device')
  if (!token) return
  try {
    await call('/v1/customer/push-device', { ...(await session()), method: 'DELETE', body: { token } })
  } catch (error) {
    if (error.status !== 401) throw error
  }
  await SecureStore.deleteItemAsync('lastcart-push-device')
}

export async function deleteAccount(password) {
  const account = await loadAccount()
  if (!account || account.provider === 'google') throw new Error('password_account_required')
  await call('/api/auth/delete-user', { ...accountHeaders(account), method: 'POST', body: { password } })
  await Promise.all([
    SecureStore.deleteItemAsync('lastcart-account'),
    SecureStore.deleteItemAsync('lastcart-push-device'),
  ])
}
