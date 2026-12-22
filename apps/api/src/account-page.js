import { logoUrl } from './brand.js'

export const resetPage = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Reset LastCart password</title>
<link rel="icon" type="image/png" href="${logoUrl}">
<style>body{background:#080908;color:#f5f5ea;font:16px system-ui;max-width:35rem;margin:4rem auto;padding:1rem}form{display:grid;gap:1rem}input,button{font:inherit;padding:.75rem}button{background:#c8e337;color:#080908}</style>
<img src="${logoUrl}" width="58" height="58" alt="LastCart">
<h1>Reset your password</h1>
<form><label>New password <input type="password" name="password" autocomplete="new-password" minlength="8" maxlength="128" required></label><button>Save password</button></form>
<p role="status" aria-live="polite"></p>
<script>
const token = new URLSearchParams(location.search).get('token')
const form = document.querySelector('form')
const status = document.querySelector('[role=status]')
if (!token) {
  form.hidden = true
  status.textContent = 'This reset link is missing its token. Request a new password reset link from the app.'
}
form.onsubmit = async event => {
  event.preventDefault()
  if (!token) return
  const password = String(new FormData(form).get('password') || '')
  if (password.length < 8) {
    status.textContent = 'Use a password with at least 8 characters.'
    return
  }
  const button = event.submitter
  button.disabled = true
  try {
    const response = await fetch('/api/auth/reset-password', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({token,newPassword:password}),
    })
    if (!response.ok) throw Error()
    form.hidden = true
    history.replaceState(null,'',location.pathname)
    status.textContent = 'Password updated. Return to the LastCart app to sign in.'
  } catch { status.textContent = 'Could not reset your password. Request another reset link.' }
  finally { button.disabled = false }
}
</script></html>`

export const verifiedPage = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Return to LastCart</title><style>body{background:#080908;color:#f2f1e8;font:16px system-ui;max-width:34rem;margin:4rem auto;padding:1rem}</style>
<img src="${logoUrl}" width="58" height="58" alt="LastCart">
<h1>Return to LastCart</h1><p>Open the app and sign in with your email.</p></html>`
