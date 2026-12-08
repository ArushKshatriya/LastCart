import * as SecureStore from 'expo-secure-store'
import { findDeals } from '@lastcart/shared'
import { useInfiniteQuery } from '@tanstack/react-query'
import { deals } from './demo'

const origin = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '')
export const connected = Boolean(origin)

async function call(path, { token, key, body, method = 'GET', signal, includeToken = false } = {}) {
  const response = await fetch(origin + path, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(key && { 'Idempotency-Key': key }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
    signal,
  })
  const data = await response.json()
  if (!response.ok) {
    const error = new Error(data.error || 'request_failed')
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
      if (account) return account.token
      const stored = await SecureStore.getItemAsync('lastcart-session')
      const existing = stored && JSON.parse(stored)
      if (existing?.origin === origin && existing.expiresAt > Date.now()) return existing.token
      const guest = await call('/v1/sessions/guest', { method: 'POST' })
      await SecureStore.setItemAsync('lastcart-session', JSON.stringify({ ...guest, origin }))
      return guest.token
    })().finally(() => { pendingSession = undefined })
  }
  return pendingSession
}

export function useDeals(locality, category = 'All', query = '', filters = { sort: 'nearby', maxDistance: Infinity, minDiscount: 0 }) {
  return useInfiniteQuery({
    queryKey: ['deals', locality, category, query, filters.sort, String(filters.maxDistance), filters.minDiscount],
    initialPageParam: null,
    getNextPageParam: page => page.nextCursor ?? undefined,
    queryFn: ({ pageParam, signal }) => {
      if (!connected) return { items: findDeals(deals, { locality, category, query, ...filters }) }
      const params = new URLSearchParams({ locality, q: query.trim().slice(0, 100), sort: filters.sort, minDiscount: String(filters.minDiscount) })
      if (category !== 'All') params.set('category', category)
      if (Number.isFinite(filters.maxDistance)) params.set('radius', String(filters.maxDistance))
      if (pageParam) params.set('cursor', pageParam)
      return call(`/v1/deals?${params}`, { signal })
    },
  })
}

export async function reserveShop(shopId, lines, key) {
  return call('/v1/reservations', {
    token: await session(), method: 'POST', key,
    body: { shopId, items: lines.map(({ deal, quantity }) => ({ batchId: deal.id, quantity })) },
  })
}

export async function reservations() {
  return call('/v1/reservations', { token: await session() })
}

export async function cancelOrder(id) {
  return call(`/v1/reservations/${id}/cancel`, { token: await session(), method: 'POST' })
}

export const imageUrl = path => origin && path ? origin + path : undefined

export async function pickupPreferences() {
  return call('/v1/customer/preferences', { token: await session() })
}

export async function updatePickupPreferences(pickupUpdates) {
  return call('/v1/customer/preferences', { token: await session(), method: 'PATCH', body: { pickupUpdates } })
}

export async function pickupNotifications() {
  return call('/v1/customer/notifications', { token: await session() })
}

export async function reportListing(batchId, reason) {
  return call('/v1/customer/reports', { token: await session(), method: 'POST', body: { batchId, reason } })
}

async function loadAccount() {
  const value = await SecureStore.getItemAsync('lastcart-account')
  const account = value && JSON.parse(value)
  return account?.origin === origin ? account : null
}

export const capabilities = () => call('/v1/capabilities')
export const currentAccount = () => loadAccount()
export async function signUp(email, password, name) {
  await call('/api/auth/sign-up/email', { method: 'POST', body: { email, password, name } })
}
export async function signIn(email, password) {
  const { data, token } = await call('/api/auth/sign-in/email', { method: 'POST', includeToken: true, body: { email, password } })
  if (!token) throw new Error('account_token_missing')
  await unregisterDevice()
  const account = { email: data.user.email, token, origin }
  await SecureStore.setItemAsync('lastcart-account', JSON.stringify(account))
  return account
}
export async function signOut() {
  const account = await loadAccount()
  if (!account) return
  await unregisterDevice()
  try {
    await call('/api/auth/sign-out', { token: account.token, method: 'POST' })
  } finally {
    await SecureStore.deleteItemAsync('lastcart-account')
  }
}
export const sendReset = email => call('/api/auth/request-password-reset', {
  method: 'POST', body: { email, redirectTo: origin + '/account/reset' },
})
export const resendVerification = email => call('/api/auth/send-verification-email', { method: 'POST', body: { email } })
export const merchantUrl = () => origin && origin + '/merchant'

export async function registerDevice(token) {
  await call('/v1/customer/push-device', { token: await session(), method: 'PUT', body: { token } })
  await SecureStore.setItemAsync('lastcart-push-device', token)
}
export async function unregisterDevice() {
  const token = await SecureStore.getItemAsync('lastcart-push-device')
  if (!token) return
  try {
    await call('/v1/customer/push-device', { token: await session(), method: 'DELETE', body: { token } })
  } catch (error) {
    if (error.status !== 401) throw error
  }
  await SecureStore.deleteItemAsync('lastcart-push-device')
}

export async function deleteAccount(password) {
  const account = await loadAccount()
  if (!account) throw new Error('account_required')
  await call('/api/auth/delete-user', { token: account.token, method: 'POST', body: { password } })
  await Promise.all([
    SecureStore.deleteItemAsync('lastcart-account'),
    SecureStore.deleteItemAsync('lastcart-push-device'),
  ])
}
