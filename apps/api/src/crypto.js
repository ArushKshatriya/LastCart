const encoder = new TextEncoder()
const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')

export async function digest(value) {
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)))
}

export function sessionToken() {
  return hex(crypto.getRandomValues(new Uint8Array(32)))
}

export async function pickupToken(secret, id) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(`lastcart:pickup:v1:${id}`)))
}

export async function equalSecrets(a, b) {
  const [left, right] = await Promise.all([digest(a), digest(b)])
  let difference = 0
  for (let index = 0; index < left.length; index++) difference |= left.charCodeAt(index) ^ right.charCodeAt(index)
  return difference === 0
}
