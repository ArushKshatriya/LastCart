import { APIError, createAuthEndpoint, sessionMiddleware } from 'better-auth/api'
import { setSessionCookie, deleteSessionCookie } from 'better-auth/cookies'
import { z } from 'zod'

const email = z.string().trim().toLowerCase().email().max(254)
const credentials = z.object({ email, password: z.string().min(1).max(128) })
const signup = credentials.extend({ name: z.string().trim().min(1).max(80), password: z.string().min(8).max(128) })
const firebaseUserId = uid => 'firebase:' + uid

async function firebase(key, action, fields) {
  const endpoint = new URL('https://identitytoolkit.googleapis.com/v1/accounts:' + action)
  endpoint.searchParams.set('key', key)
  const response = await fetch(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields), signal: AbortSignal.timeout(10000),
  }).catch(() => null)
  const data = await response?.json().catch(() => null)
  if (response?.ok && data) return data
  const code = data?.error?.message?.split(' : ')[0]
  if (code === 'EMAIL_EXISTS') throw new APIError('CONFLICT', { code: 'USER_ALREADY_EXISTS' })
  if (['EMAIL_NOT_FOUND', 'INVALID_LOGIN_CREDENTIALS', 'INVALID_PASSWORD', 'USER_DISABLED'].includes(code)) {
    throw new APIError('UNAUTHORIZED', { code: 'INVALID_EMAIL_OR_PASSWORD' })
  }
  if (['QUOTA_EXCEEDED', 'DAILY_LIMIT_EXCEEDED', 'EMAIL_RATE_LIMIT_EXCEEDED'].includes(code)) {
    throw new APIError('SERVICE_UNAVAILABLE', { code: 'AUTH_EMAIL_PAUSED' })
  }
  if (code === 'TOO_MANY_ATTEMPTS_TRY_LATER' || response?.status === 429) {
    throw new APIError('TOO_MANY_REQUESTS', { code: 'TOO_MANY_ATTEMPTS' })
  }
  if (code === 'WEAK_PASSWORD') throw new APIError('BAD_REQUEST', { code: 'WEAK_PASSWORD' })
  throw new APIError('SERVICE_UNAVAILABLE', { code: 'AUTH_EMAIL_UNAVAILABLE' })
}

export function firebaseEmail(env) {
  const request = (action, fields) => firebase(env.FIREBASE_WEB_API_KEY, action, fields)
  const sendVerification = idToken => request('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken })
  const authenticate = async ({ email, password }) => {
    const { idToken } = await request('signInWithPassword', { email, password, returnSecureToken: true })
    if (!idToken) throw new APIError('SERVICE_UNAVAILABLE', { code: 'AUTH_EMAIL_UNAVAILABLE' })
    return idToken
  }
  const profile = async idToken => {
    const { users } = await request('lookup', { idToken })
    const user = users?.[0]
    if (!user?.localId || !user.email) throw new APIError('UNAUTHORIZED', { code: 'INVALID_EMAIL_OR_PASSWORD' })
    return user
  }
  return {
    id: 'lastcart-firebase-email',
    endpoints: {
      firebaseSignup: createAuthEndpoint('/firebase/sign-up', { method: 'POST', body: signup }, async ctx => {
        const { email, password, name } = ctx.body
        const existing = await ctx.context.internalAdapter.findUserByEmail(email)
        if (existing) throw new APIError('CONFLICT', { code: 'USER_ALREADY_EXISTS' })
        const { idToken } = await request('signUp', { email, password, returnSecureToken: true })
        if (!idToken) throw new APIError('SERVICE_UNAVAILABLE', { code: 'AUTH_EMAIL_UNAVAILABLE' })
        await request('update', { idToken, displayName: name })
        await sendVerification(idToken)
        return ctx.json({ status: true })
      }),
      firebaseSignin: createAuthEndpoint('/firebase/sign-in', { method: 'POST', body: credentials }, async ctx => {
        const idToken = await authenticate(ctx.body)
        const user = await profile(idToken)
        if (user.emailVerified !== true) throw new APIError('FORBIDDEN', { code: 'EMAIL_NOT_VERIFIED' })
        const id = firebaseUserId(user.localId)
        const address = user.email.toLowerCase()
        const now = Date.now()
        await env.DB.prepare(`
          INSERT INTO auth_user (id, name, email, email_verified, created_at, updated_at)
          VALUES (?, ?, ?, 1, ?, ?) ON CONFLICT DO NOTHING
        `).bind(id, user.displayName || address, address, now, now).run()
        const adapter = ctx.context.internalAdapter
        const account = await adapter.findUserByEmail(address)
        if (account?.user.id !== id) throw new APIError('CONFLICT', { code: 'account_not_linked' })
        const session = await adapter.createSession(id, true, { expiresAt: new Date(now + 3600000) }, true)
        if (!session) throw new APIError('SERVICE_UNAVAILABLE', { code: 'AUTH_EMAIL_UNAVAILABLE' })
        await setSessionCookie(ctx, { session, user: account.user }, true)
        return ctx.json({ user: { email: address, name: account.user.name } })
      }),
      firebaseVerify: createAuthEndpoint('/firebase/send-verification', { method: 'POST', body: credentials }, async ctx => {
        const token = await authenticate(ctx.body)
        if (!(await profile(token)).emailVerified) await sendVerification(token)
        return ctx.json({ status: true })
      }),
      firebaseReset: createAuthEndpoint('/firebase/request-reset', { method: 'POST', body: z.object({ email }) }, async ctx => {
        try {
          await request('sendOobCode', { requestType: 'PASSWORD_RESET', email: ctx.body.email })
        } catch (error) {
          if (!(error instanceof APIError) || error.status !== 'UNAUTHORIZED') throw error
        }
        return ctx.json({ status: true })
      }),
      firebaseDelete: createAuthEndpoint('/firebase/delete-user', {
        method: 'POST', body: z.object({ password: credentials.shape.password }), use: [sessionMiddleware],
      }, async ctx => {
        const user = ctx.context.session.user
        const idToken = await authenticate({ email: user.email, password: ctx.body.password })
        const remote = await profile(idToken)
        if (firebaseUserId(remote.localId) !== user.id) throw new APIError('FORBIDDEN', { code: 'account_not_linked' })
        await request('delete', { idToken })
        await ctx.context.internalAdapter.deleteUser(user.id)
        deleteSessionCookie(ctx)
        return ctx.json({ success: true })
      }),
    },
  }
}
