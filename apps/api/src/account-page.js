import { logoUrl } from './brand.js'

export const resetPage = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Reset LastCart password</title>
<link rel="icon" type="image/png" href="${logoUrl}">
<style>body{background:#080908;color:#f5f5ea;font:16px system-ui;max-width:35rem;margin:3rem auto;padding:1rem}form{display:grid;gap:1rem}label{display:grid;gap:.35rem;font-size:.9rem;color:#c7c9bc}input,button{font:inherit;padding:.8rem;border-radius:10px;border:1px solid #2b2e26}input{background:#141610;color:#f5f5ea}button{background:#c8e337;color:#080908;font-weight:700;border:0;cursor:pointer}button:disabled{opacity:.6}.toggle{display:flex;align-items:center;gap:.5rem;color:#f5f5ea}.err{color:#ff7b47}.ok{color:#c8e337}</style>
<img src="${logoUrl}" width="58" height="58" alt="LastCart">
<h1>Reset your password</h1>
<form><label>New password (8+ chars, 1 capital, 1 small, 1 special character) <input type="password" name="password" autocomplete="new-password" minlength="8" maxlength="128" required></label><label>Confirm new password <input type="password" name="confirm" autocomplete="new-password" minlength="8" maxlength="128" required></label><label class="toggle"><input type="checkbox" id="showPw" style="width:auto"> Show passwords</label><button>Save password</button></form>
<p role="status" aria-live="polite"></p>
<script>
const token = new URLSearchParams(location.search).get('token')
const form = document.querySelector('form')
const status = document.querySelector('[role=status]')
const pwInput = form.querySelector('input[name=password]')
const confirmInput = form.querySelector('input[name=confirm]')
const showPw = document.getElementById('showPw')
showPw.onchange = () => {
  const type = showPw.checked ? 'text' : 'password'
  pwInput.type = type
  confirmInput.type = type
}
if (!token) {
  form.hidden = true
  status.className = 'err'
  status.textContent = 'This reset link is missing its token. Request a new password reset link from LastCart.'
}
form.onsubmit = async event => {
  event.preventDefault()
  if (!token) return
  const password = String(pwInput.value || '')
  const confirm = String(confirmInput.value || '')
  status.className = ''
  if (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[^A-Za-z0-9\s]/.test(password)) {
    status.className = 'err'
    status.textContent = 'Use at least 8 characters with 1 uppercase letter, 1 lowercase letter, and 1 special character.'
    return
  }
  if (password !== confirm) {
    status.className = 'err'
    status.textContent = 'Passwords do not match. Re-enter both fields.'
    return
  }
  const button = event.submitter
  button.disabled = true
  try {
    const response = await fetch('/api/auth/reset-password', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({token,newPassword:password}),
    })
    const body = await response.json().catch(() => null)
    if (!response.ok) {
      status.className = 'err'
      status.textContent = body?.code === 'INVALID_TOKEN'
        ? 'This reset link has expired or already been used. Request a new reset link from LastCart.'
        : (body?.message || 'Could not reset your password. Request another reset link.')
      return
    }
    form.hidden = true
    history.replaceState(null,'',location.pathname)
    status.className = 'ok'
    status.textContent = 'Password updated! Return to the LastCart app to sign in.'
  } catch {
    status.className = 'err'
    status.textContent = 'Network error. Check your connection and try again.'
  }
  finally { button.disabled = false }
}
</script></html>`

export const verifiedPage = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Email verified — LastCart</title><style>body{background:#080908;color:#f2f1e8;font:16px system-ui;max-width:34rem;margin:4rem auto;padding:1rem}h1{color:#c8e337}</style>
<img src="${logoUrl}" width="58" height="58" alt="LastCart">
<h1>Email verified!</h1><p>Return to the LastCart app — it will log you in automatically.</p></html>`
