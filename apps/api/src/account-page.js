export const resetPage = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Reset LastCart password</title>
<style>body{background:#080908;color:#f5f5ea;font:16px system-ui;max-width:35rem;margin:4rem auto;padding:1rem}form{display:grid;gap:1rem}input,button{font:inherit;padding:.75rem}button{background:#c8e337;color:#080908}</style>
<h1>Reset your password</h1>
<form><label>New password <input type="password" name="password" autocomplete="new-password" minlength="10" maxlength="128" required></label><button>Save password</button></form>
<p role="status" aria-live="polite"></p>
<script>
const token = new URLSearchParams(location.search).get('token')
const form = document.querySelector('form')
const status = document.querySelector('[role=status]')
form.onsubmit = async event => {
  event.preventDefault()
  const button = event.submitter
  button.disabled = true
  try {
    const response = await fetch('/api/auth/reset-password', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({token,newPassword:new FormData(form).get('password')}),
    })
    if (!response.ok) throw Error()
    form.hidden = true
    history.replaceState(null,'',location.pathname)
    status.textContent = 'Password updated. Return to the LastCart app to sign in.'
  } catch { status.textContent = 'Could not reset your password. Request another reset link.' }
  finally { button.disabled = false }
}
</script></html>`
