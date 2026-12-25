import { expo } from '@better-auth/expo'
import { authSettings } from './auth-settings.js'
import { betterAuth } from 'better-auth'
import { bearer } from 'better-auth/plugins'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { drizzle } from 'drizzle-orm/d1'
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

const instant = key => integer(key, { mode: 'timestamp_ms' })
const auditDates = () => ({ createdAt: instant('created_at').notNull(), updatedAt: instant('updated_at').notNull() })
const user = sqliteTable('auth_user', {
  id: text().primaryKey(), name: text().notNull(), email: text().notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text(), ...auditDates(),
})
const session = sqliteTable('auth_session', {
  id: text().primaryKey(), expiresAt: instant('expires_at').notNull(), token: text().notNull().unique(),
  ipAddress: text('ip_address'), userAgent: text('user_agent'),
  userId: text('user_id').notNull().references(() => user.id), ...auditDates(),
})
const account = sqliteTable('auth_account', {
  id: text().primaryKey(), accountId: text('account_id').notNull(), providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id), accessToken: text('access_token'),
  refreshToken: text('refresh_token'), idToken: text('id_token'), accessTokenExpiresAt: instant('access_token_expires_at'),
  refreshTokenExpiresAt: instant('refresh_token_expires_at'), scope: text(), password: text(), ...auditDates(),
})
const verification = sqliteTable('auth_verification', {
  id: text().primaryKey(), identifier: text().notNull(), value: text().notNull(),
  expiresAt: instant('expires_at').notNull(), ...auditDates(),
})
const schema = { user, session, account, verification }

async function email(env, address, subject, url) {
  const escaped = url.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  const escapedSubject = subject.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const html = `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:24px auto;padding:24px;background:#0e100d;color:#f2f1e8;border-radius:14px;border:1px solid #2b2e26"><h2 style="margin:0 0 12px;color:#c8e337">${escapedSubject}</h2><p style="margin:0 0 18px;line-height:1.5">Tap the button below to continue with your LastCart account.</p><p style="margin:0 0 18px"><a href="${escaped}" style="display:inline-block;padding:12px 20px;background:#c8e337;color:#080908;font-weight:700;text-decoration:none;border-radius:10px">Continue to LastCart</a></p><p style="margin:0;font-size:12px;color:#9ea292;word-break:break-all">Or open this link: ${escaped}</p></div>`
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.AUTH_EMAIL_FROM, to: [address], subject, text: url, html }),
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) {
    console.error('Resend email delivery failed:', response.status)
    throw new Error('auth_email_delivery_failed')
  }
}

export function makeAuth(env) {
  const settings = authSettings(env)
  const secure = Boolean(settings.origin?.startsWith('https:'))
  const localHost = settings.origin ? new URL(settings.origin).hostname : null
  const expoLanTrustedOrigins = ['exp://localhost:*/**', 'exp://127.0.0.1:*/**', 'exp://10.*/**', 'exp://192.168.*/**']
  const localTrustedOrigins = !secure && settings.origin
    ? [
        'exp://',
        'http://localhost:*',
        'http://127.0.0.1:*',
        'http://10.0.2.2:*',
        ...(localHost && !['localhost', '127.0.0.1', '10.0.2.2'].includes(localHost) ? [`http://${localHost}:*`] : []),
      ]
    : []
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: ['lastcart://', ...expoLanTrustedOrigins, ...localTrustedOrigins],
    advanced: {
      useSecureCookies: secure,
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', secure },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      freshAge: 60 * 60,
    },
    account: { accountLinking: { enabled: false }, encryptOAuthTokens: true },
    socialProviders: settings.google ? {
      google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
    } : {},
    database: drizzleAdapter(drizzle(env.DB, { schema }), { provider: 'sqlite', schema, transaction: false }),
    emailAndPassword: {
      enabled: settings.resendEmail, requireEmailVerification: true, minPasswordLength: 8, maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user: target, url }) => {
        const link = new URL('/account/reset', env.BETTER_AUTH_URL)
        const parsed = new URL(url)
        const token = parsed.searchParams.get('token') || parsed.pathname.split('/').filter(Boolean).at(-1)
        if (!token) throw new Error('missing_reset_token')
        link.searchParams.set('token', token)
        return email(env, target.email, 'Reset your LastCart password', link.href)
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendVerificationEmail: ({ user: target, url }) => email(env, target.email, 'Verify your LastCart email', url),
    },
    user: { deleteUser: { enabled: true } },
    plugins: [expo(), bearer({ requireSignature: true })],
  })
}
