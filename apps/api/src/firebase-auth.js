import { isStrongPassword } from '@lastcart/shared'
import { digest, sessionToken } from './crypto.js'

const FIREBASE_BASE = 'https://identitytoolkit.googleapis.com/v1/'
const SESSION_TTL_MS = 30 * 86_400_000
const SESSION_RENEW_THRESHOLD_MS = 15 * 86_400_000

async function firebaseRequest(apiKey, endpoint, body) {
  const response = await fetch(`${FIREBASE_BASE}${endpoint}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  })
  const data = await response.json().catch(() => null)
  return { ok: response.ok, status: response.status, data }
}

function mapFirebaseError(data) {
  const raw = String(data?.error?.message ?? '').split(' : ')[0].trim()
  if (raw === 'EMAIL_EXISTS') return { status: 409, error: 'USER_ALREADY_EXISTS' }
  if (raw === 'INVALID_EMAIL') return { status: 400, error: 'invalid_email' }
  if (raw.startsWith('WEAK_PASSWORD')) return { status: 400, error: 'PASSWORD_TOO_SHORT' }
  if (raw === 'INVALID_LOGIN_CREDENTIALS' || raw === 'INVALID_PASSWORD' || raw === 'EMAIL_NOT_FOUND') {
    return { status: 401, error: 'INVALID_EMAIL_OR_PASSWORD' }
  }
  if (raw === 'USER_DISABLED') return { status: 403, error: 'account_disabled' }
  if (raw === 'TOO_MANY_ATTEMPTS_TRY_LATER') return { status: 429, error: 'rate_limited' }
  return { status: 502, error: 'auth_service_unavailable' }
}

async function hasConflictingAccount(db, email) {
  const row = await db.prepare(`
    SELECT 1 AS found FROM auth_user u
    JOIN auth_account a ON a.user_id = u.id
    WHERE lower(u.email) = lower(?) AND a.provider_id <> 'firebase'
    LIMIT 1
  `).bind(email).first()
  return Boolean(row)
}

async function lookupFirebaseUser(apiKey, idToken) {
  const res = await firebaseRequest(apiKey, 'accounts:lookup', { idToken })
  const user = res.ok ? res.data?.users?.[0] : null
  if (!user?.localId || !user?.email) return null
  return user
}

export async function firebaseSignUp(db, env, { email, password, name }) {
  if (!isStrongPassword(password)) {
    return { status: 400, body: { error: typeof password === 'string' && password.length < 8 ? 'PASSWORD_TOO_SHORT' : 'PASSWORD_TOO_WEAK' } }
  }
  const cleanEmail = email.trim().toLowerCase()
  if (await hasConflictingAccount(db, cleanEmail)) {
    return { status: 409, body: { error: 'account_not_linked' } }
  }
  const signup = await firebaseRequest(env.FIREBASE_WEB_API_KEY, 'accounts:signUp', {
    email: cleanEmail,
    password,
    returnSecureToken: true,
  })
  if (!signup.ok || !signup.data?.idToken) {
    const mapped = mapFirebaseError(signup.data)
    return { status: mapped.status, body: { error: mapped.error } }
  }
  if (name?.trim()) {
    await firebaseRequest(env.FIREBASE_WEB_API_KEY, 'accounts:update', {
      idToken: signup.data.idToken,
      displayName: name.trim(),
      returnSecureToken: false,
    }).catch(() => {})
  }
  const mail = await firebaseRequest(env.FIREBASE_WEB_API_KEY, 'accounts:sendOobCode', {
    requestType: 'VERIFY_EMAIL',
    idToken: signup.data.idToken,
  })
  if (!mail.ok) {
    const mapped = mapFirebaseError(mail.data)
    return {
      status: mapped.status === 429 ? 429 : 502,
      body: { error: mapped.status === 429 ? 'rate_limited' : 'auth_email_delivery_failed' },
    }
  }
  return { status: 200, body: { sent: true, email: cleanEmail } }
}

export async function firebaseSignIn(db, env, { email, password }) {
  const cleanEmail = email.trim().toLowerCase()
  if (await hasConflictingAccount(db, cleanEmail)) {
    return { status: 409, body: { error: 'account_not_linked' } }
  }
  const login = await firebaseRequest(env.FIREBASE_WEB_API_KEY, 'accounts:signInWithPassword', {
    email: cleanEmail,
    password,
    returnSecureToken: true,
  })
  if (!login.ok || !login.data?.idToken) {
    const mapped = mapFirebaseError(login.data)
    return { status: mapped.status, body: { error: mapped.error } }
  }
  const fbUser = await lookupFirebaseUser(env.FIREBASE_WEB_API_KEY, login.data.idToken)
  if (!fbUser) return { status: 502, body: { error: 'auth_service_unavailable' } }
  if (!fbUser.emailVerified) return { status: 403, body: { error: 'EMAIL_NOT_VERIFIED' } }

  const verifiedEmail = String(fbUser.email).trim().toLowerCase()
  const displayName = String(fbUser.displayName || verifiedEmail.split('@')[0] || 'User').slice(0, 80)
  const existing = await db.prepare('SELECT id, name FROM auth_user WHERE lower(email)=lower(?) LIMIT 1')
    .bind(verifiedEmail).first()
  const authUserId = existing?.id ?? `fb_${fbUser.localId}`
  const now = Date.now()
  const rawToken = `fb_${sessionToken()}`
  const tokenHash = await digest(rawToken)
  const expiresAt = now + SESSION_TTL_MS

  await db.batch([
    db.prepare(`
      INSERT INTO auth_user(id, name, email, email_verified, image, created_at, updated_at)
      VALUES(?, ?, ?, 1, NULL, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name=coalesce(nullif(auth_user.name,''), excluded.name), email_verified=1, updated_at=excluded.updated_at
    `).bind(authUserId, existing?.name || displayName, verifiedEmail, now, now),
    db.prepare(`
      INSERT INTO auth_account(id, account_id, provider_id, user_id, created_at, updated_at)
      VALUES(?, ?, 'firebase', ?, ?, ?)
      ON CONFLICT(provider_id, account_id) DO UPDATE SET user_id=excluded.user_id, updated_at=excluded.updated_at
    `).bind(`fba_${fbUser.localId}`, fbUser.localId, authUserId, now, now),
    db.prepare('INSERT INTO users(id, created_at) VALUES(?, ?) ON CONFLICT(id) DO NOTHING')
      .bind(`auth_${authUserId}`, now),
    db.prepare('INSERT INTO account_sessions(token_hash, user_id, expires_at, created_at) VALUES(?, ?, ?, ?)')
      .bind(tokenHash, authUserId, expiresAt, now),
  ])

  return {
    status: 200,
    token: rawToken,
    body: {
      user: {
        id: authUserId,
        email: verifiedEmail,
        name: existing?.name || displayName,
      },
    },
  }
}

export async function firebaseResendVerification(db, env, { email, password }) {
  const cleanEmail = email.trim().toLowerCase()
  if (await hasConflictingAccount(db, cleanEmail)) {
    return { status: 409, body: { error: 'account_not_linked' } }
  }
  const login = await firebaseRequest(env.FIREBASE_WEB_API_KEY, 'accounts:signInWithPassword', {
    email: cleanEmail,
    password,
    returnSecureToken: true,
  })
  if (!login.ok || !login.data?.idToken) {
    const mapped = mapFirebaseError(login.data)
    return { status: mapped.status, body: { error: mapped.error } }
  }
  const fbUser = await lookupFirebaseUser(env.FIREBASE_WEB_API_KEY, login.data.idToken)
  if (!fbUser) return { status: 502, body: { error: 'auth_service_unavailable' } }
  if (fbUser.emailVerified) {
    return { status: 200, body: { sent: false, alreadyVerified: true } }
  }
  const mail = await firebaseRequest(env.FIREBASE_WEB_API_KEY, 'accounts:sendOobCode', {
    requestType: 'VERIFY_EMAIL',
    idToken: login.data.idToken,
  })
  if (!mail.ok) {
    const mapped = mapFirebaseError(mail.data)
    return {
      status: mapped.status === 429 ? 429 : 502,
      body: { error: mapped.status === 429 ? 'rate_limited' : 'auth_email_delivery_failed' },
    }
  }
  return { status: 200, body: { sent: true, email: cleanEmail } }
}

export async function firebaseResetPassword(db, env, { email }) {
  const cleanEmail = email.trim().toLowerCase()
  if (await hasConflictingAccount(db, cleanEmail)) {
    return { status: 200, body: { sent: true } }
  }
  const res = await firebaseRequest(env.FIREBASE_WEB_API_KEY, 'accounts:sendOobCode', {
    requestType: 'PASSWORD_RESET',
    email: cleanEmail,
  })
  if (!res.ok) {
    const raw = String(res.data?.error?.message ?? '').split(' : ')[0].trim()
    if (raw === 'EMAIL_NOT_FOUND') return { status: 200, body: { sent: true } }
    const mapped = mapFirebaseError(res.data)
    if (mapped.status === 429) return { status: 429, body: { error: 'rate_limited' } }
    return { status: 502, body: { error: 'auth_email_delivery_failed' } }
  }
  return { status: 200, body: { sent: true } }
}

export async function firebaseSignOut(db, token) {
  if (typeof token === 'string' && token.startsWith('fb_')) {
    await db.prepare('DELETE FROM account_sessions WHERE token_hash=?').bind(await digest(token)).run()
  }
  return { status: 200, body: { success: true } }
}

export async function firebaseDeleteAccount(db, env, account, password) {
  const linked = await db.prepare(
    "SELECT account_id FROM auth_account WHERE user_id=? AND provider_id='firebase' LIMIT 1"
  ).bind(account.authUserId).first()
  if (!linked) return { status: 400, body: { error: 'account_not_firebase' } }

  const verify = await firebaseRequest(env.FIREBASE_WEB_API_KEY, 'accounts:signInWithPassword', {
    email: account.email,
    password,
    returnSecureToken: true,
  })
  if (!verify.ok || !verify.data?.idToken) {
    const mapped = mapFirebaseError(verify.data)
    return { status: mapped.status === 429 ? 429 : 400, body: { error: mapped.status === 429 ? 'rate_limited' : 'INVALID_PASSWORD' } }
  }
  const fbUser = await lookupFirebaseUser(env.FIREBASE_WEB_API_KEY, verify.data.idToken)
  if (!fbUser || fbUser.localId !== linked.account_id) {
    return { status: 403, body: { error: 'account_mismatch' } }
  }
  const deleted = await firebaseRequest(env.FIREBASE_WEB_API_KEY, 'accounts:delete', {
    idToken: verify.data.idToken,
  })
  if (!deleted.ok) {
    return { status: 502, body: { error: 'auth_service_unavailable' } }
  }
  await db.prepare('DELETE FROM auth_user WHERE id=?').bind(account.authUserId).run()
  return { status: 200, body: { deleted: true } }
}

export async function firebaseChangePassword(db, env, account, { currentPassword, newPassword, currentToken }) {
  if (!isStrongPassword(newPassword)) {
    return { status: 400, body: { error: typeof newPassword === 'string' && newPassword.length < 8 ? 'PASSWORD_TOO_SHORT' : 'PASSWORD_TOO_WEAK' } }
  }
  if (newPassword === currentPassword) {
    return { status: 400, body: { error: 'PASSWORD_SAME_AS_OLD' } }
  }
  const linked = await db.prepare(
    "SELECT account_id FROM auth_account WHERE user_id=? AND provider_id='firebase' LIMIT 1"
  ).bind(account.authUserId).first()
  if (!linked) return { status: 400, body: { error: 'account_not_firebase' } }

  const verify = await firebaseRequest(env.FIREBASE_WEB_API_KEY, 'accounts:signInWithPassword', {
    email: account.email,
    password: currentPassword,
    returnSecureToken: true,
  })
  if (!verify.ok || !verify.data?.idToken) {
    const mapped = mapFirebaseError(verify.data)
    return { status: mapped.status === 429 ? 429 : 400, body: { error: mapped.status === 429 ? 'rate_limited' : 'INVALID_CURRENT_PASSWORD' } }
  }
  const fbUser = await lookupFirebaseUser(env.FIREBASE_WEB_API_KEY, verify.data.idToken)
  if (!fbUser || fbUser.localId !== linked.account_id) {
    return { status: 403, body: { error: 'account_mismatch' } }
  }

  const updated = await firebaseRequest(env.FIREBASE_WEB_API_KEY, 'accounts:update', {
    idToken: verify.data.idToken,
    password: newPassword,
    returnSecureToken: true,
  })
  if (!updated.ok) {
    const mapped = mapFirebaseError(updated.data)
    if (mapped.error === 'PASSWORD_TOO_SHORT') return { status: 400, body: { error: 'PASSWORD_TOO_WEAK' } }
    return { status: mapped.status === 429 ? 429 : 502, body: { error: mapped.status === 429 ? 'rate_limited' : 'auth_service_unavailable' } }
  }

  if (typeof currentToken === 'string' && currentToken.startsWith('fb_')) {
    const keepHash = await digest(currentToken)
    await db.prepare('DELETE FROM account_sessions WHERE user_id=? AND token_hash<>?')
      .bind(account.authUserId, keepHash).run().catch(() => {})
  }
  return { status: 200, body: { updated: true } }
}

export async function firebaseSession(db, token) {
  if (typeof token !== 'string' || !/^fb_[0-9a-f]{64}$/.test(token)) return null
  const now = Date.now()
  const tokenHash = await digest(token)
  const row = await db.prepare(`
    SELECT u.id, u.email, u.name, u.email_verified AS emailVerified, s.expires_at AS expiresAt
    FROM account_sessions s
    JOIN auth_user u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?
  `).bind(tokenHash, now).first()
  if (!row?.emailVerified) return null
  if (row.expiresAt - now < SESSION_RENEW_THRESHOLD_MS) {
    await db.prepare('UPDATE account_sessions SET expires_at=? WHERE token_hash=?')
      .bind(now + SESSION_TTL_MS, tokenHash).run()
  }
  const userId = `auth_${row.id}`
  await db.prepare('INSERT INTO users(id, created_at) VALUES(?, ?) ON CONFLICT(id) DO NOTHING')
    .bind(userId, now).run()
  return { id: userId, authUserId: row.id, email: row.email, name: row.name }
}
