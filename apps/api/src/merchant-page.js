export const merchantPage = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>LastCart Merchant</title>
<style>
:root{color-scheme:dark;font:16px system-ui;color:#f2f1e8;background:#080908}
body{max-width:52rem;margin:auto;padding:1.5rem}section{padding:1.3rem 0;border-bottom:1px solid #363a2e}
h1{font-size:clamp(2rem,7vw,4rem);line-height:.92;margin:.5em 0}
h2{margin:.2em 0 .7em}small{color:#a2a597}button,input,select{font:inherit;padding:.65em;color:inherit;background:#151711;border:1px solid #363a2e;min-width:0}
button{background:#c8e337;color:#080908;font-weight:700;cursor:pointer}
button:disabled{opacity:.55;cursor:wait}.row{display:flex;flex-wrap:wrap;align-items:center;gap:.55em}
.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(11rem,1fr));gap:.75rem;margin-bottom:1rem}
label{display:grid;gap:.3rem}li{padding:.55rem 0}pre{white-space:pre-wrap}
#status{min-height:1.5em;color:#c8e337}video{width:min(100%,22rem);margin-top:.8rem}
</style>
<main>
<h1>LASTCART MERCHANT</h1>
<section>
  <form id="connect" class="row">
    <label>Shop access key<input id="key" type="password" required autocomplete="off"></label>
    <button>Load inventory</button>
  </form>
  <p id="status" role="status" aria-live="polite"></p>
</section>
<section id="accounts" hidden>
  <h2>Merchant account</h2>
  <form id="merchant-login" class="row">
    <label>Email<input type="email" name="email" autocomplete="username" required></label>
    <label>Password<input type="password" name="password" autocomplete="current-password" required></label>
    <button>Sign in</button>
  </form>
  <label id="shop-picker" hidden>Active shop<select id="active-shop"></select></label>
  <p id="applications"></p>
  <details id="onboarding" hidden><summary>Apply to list a shop</summary>
    <form id="apply">
      <div class="fields">
        <label>Shop name<input name="name" required maxlength="80"></label>
        <label>Locality<select name="locality"><option>Thane West</option><option>Mumbai</option><option>Navi Mumbai</option></select></label>
        <label>Latitude<input name="latitude" type="number" min="18" max="20" step="any" required></label>
        <label>Longitude<input name="longitude" type="number" min="72" max="74" step="any" required></label>
        <label>Contact phone<input name="phone" type="tel" required></label>
        <label>Food business licence number<input name="licenseNumber" inputmode="numeric" pattern="[0-9]{14}" required></label>
      </div>
      <div id="challenge"></div>
      <button>Submit application</button>
    </form>
  </details>
</section>
<section>
  <h2>Verify a pickup</h2>
  <form id="redeem" class="row">
    <label>Pickup code<input id="code" required minlength="64" maxlength="64" autocomplete="off" spellcheck="false"></label>
    <button>Redeem pickup</button><button type="button" id="scan" hidden>Scan QR</button>
  </form>
  <video id="camera" playsinline hidden></video>
</section>
<section>
  <h2>Inventory</h2>
  <ul id="stock"></ul>
</section>
<section>
  <h2>List a batch</h2>
  <form id="listing">
    <div class="fields">
      <label>Product name<input name="name" required maxlength="90"></label>
      <label>Brand<input name="brand" required maxlength="60"></label>
      <label>Category<select name="category"><option>Bakery</option><option>Produce</option><option>Dairy</option><option>Pantry</option></select></label>
      <label>Offer price (₹)<input name="price" type="number" min=".01" step=".01" required></label>
      <label>Original price (₹)<input name="original" type="number" min=".01" step=".01" required></label>
      <label>Quantity<input name="stock" type="number" min="1" max="9999" required></label>
      <label>Batch date type<select name="dateType"><option>Use by</option><option>Best before</option></select></label>
      <label>Batch date and time (IST)<input name="dateAt" type="datetime-local" required></label>
      <label>Pickup cutoff (IST)<input name="pickupUntil" type="datetime-local" required></label>
    </div>
    <button>Publish batch</button>
  </form>
</section>
</main>
<script>
const element = id => document.getElementById(id)
let accountToken
let challengeWidget
const authorization = () => {
  const shop = element('active-shop').value
  return accountToken && shop ? { Authorization: 'Bearer ' + accountToken, 'X-LastCart-Shop': shop }
    : { Authorization: 'Bearer ' + element('key').value.trim() }
}
const status = message => { element('status').textContent = message }
const readable = error => ({
  merchant_required: 'Enter the correct shop key.',
  merchant_not_configured: 'The merchant console needs a shop key on the server.',
  pickup_unavailable: 'This pickup has expired, was already collected, or belongs to another shop.',
  invalid_batch: 'Check the batch dates, prices and quantities.',
  challenge_failed: 'Complete the verification check and try again.',
  batch_unavailable: 'The requested stock change could not be applied.'
})[error.message] || 'The server could not complete the request.'
async function action(button, task) {
  button.disabled = true
  try { await task() } catch (error) { status(readable(error)) }
  finally { button.disabled = false }
}
async function api(path, method = 'GET', body) {
  const response = await fetch('/v1/merchant' + path, {
    method,
    headers: { ...authorization(), 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error)
  return data
}
async function loadStock() {
  const { items } = await api('/batches')
  element('stock').replaceChildren(...items.map(item => {
    const row = document.createElement('li')
    row.className = 'row'
    const text = document.createElement('span')
    text.textContent = item.name + ' · ' + item.stock + ' available' + (item.suspended ? ' · suspended' : '')
    row.append(text)
    if (item.suspended) return row
    for (const delta of [-1, 1]) {
      const button = document.createElement('button')
      button.textContent = delta < 0 ? '−1' : '+1'
      button.onclick = () => action(button, async () => {
        await api('/batches/' + item.id, 'PATCH', { delta })
        await loadStock()
        status('Stock updated.')
      })
      row.append(button)
    }
    const upload = document.createElement('input')
    upload.type = 'file'
    upload.accept = 'image/png,image/jpeg'
    upload.setAttribute('aria-label', 'Upload photo for ' + item.name)
    upload.onchange = async () => {
      const file = upload.files[0]
      if (!file) return
      if (file.size > 2000000) { status('Choose a JPEG or PNG under 2 MB.'); return }
      await action(upload, async () => {
        const response = await fetch('/v1/merchant/batches/' + item.id + '/image', {
          method: 'PUT', headers: authorization(), body: file,
        })
        if (!response.ok) throw new Error((await response.json()).error)
        status('Product photo uploaded.')
      })
    }
    row.append(upload)
    const suspend = document.createElement('button')
    suspend.textContent = 'Suspend'
    suspend.onclick = () => {
      if (!confirm('Suspend this batch and cancel its outstanding pickups?')) return
      void action(suspend, async () => {
        await api('/batches/' + item.id + '/suspend', 'POST')
        await loadStock()
        status('Batch suspended.')
      })
    }
    row.append(suspend)
    return row
  }))
}
async function customer(path, body) {
  const response = await fetch('/v1/customer/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + accountToken, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error)
  return result
}
async function loadApplications() {
  const { items } = await customer('merchant-application')
  const approved = items.filter(item => item.status === 'approved')
  const picker = element('active-shop')
  const previous = picker.value
  picker.replaceChildren(...approved.map(item => new Option(item.name, item.shopId)))
  if (approved.some(item => item.shopId === previous)) picker.value = previous
  element('shop-picker').hidden = !approved.length
  element('onboarding').hidden = false
  element('applications').textContent = items.map(item => item.name + ' · ' + item.status).join(' / ')
  if (approved.length) await loadStock()
  else element('stock').replaceChildren()
}
fetch('/v1/capabilities').then(response => response.json()).then(data => {
  element('accounts').hidden = !data.accounts
  if (!data.merchantChallengeSiteKey) return
  const library = document.createElement('script')
  library.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
  library.onload = () => {
    challengeWidget = window.turnstile.render('#challenge', {
      sitekey: data.merchantChallengeSiteKey, action: 'merchant_application',
    })
  }
  document.head.append(library)
}).catch(() => {})
element('active-shop').onchange = () => { void loadStock().catch(error => status(readable(error))) }
element('merchant-login').onsubmit = event => {
  event.preventDefault()
  const form = event.currentTarget
  const data = Object.fromEntries(new FormData(form))
  void action(event.submitter, async () => {
    const response = await fetch('/api/auth/sign-in/email', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    })
    if (!response.ok || !response.headers.get('set-auth-token')) throw new Error('merchant_required')
    accountToken = response.headers.get('set-auth-token')
    form.reset()
    await loadApplications()
    status('Merchant account signed in.')
  })
}
element('apply').onsubmit = event => {
  event.preventDefault()
  const form = event.currentTarget
  const data = Object.fromEntries(new FormData(form))
  void action(event.submitter, async () => {
    try {
      const challenge = challengeWidget === undefined ? undefined : window.turnstile.getResponse(challengeWidget) || undefined
      await customer('merchant-application', { ...data, latitude: Number(data.latitude), longitude: Number(data.longitude), challenge })
    } finally {
      if (challengeWidget !== undefined) window.turnstile.reset(challengeWidget)
    }
    form.reset()
    await loadApplications()
    status('Application submitted for review.')
  })
}
element('connect').onsubmit = event => {
  event.preventDefault()
  accountToken = undefined
  element('active-shop').replaceChildren()
  element('shop-picker').hidden = true
  element('onboarding').hidden = true
  void action(event.submitter, async () => { await loadStock(); status('Inventory loaded.') })
}
element('redeem').onsubmit = event => {
  event.preventDefault()
  void action(event.submitter, async () => {
    const { id } = await api('/pickups/redeem', 'POST', { code: element('code').value.trim() })
    element('code').value = ''
    status('Collected. Reservation ' + id)
  })
}
element('listing').onsubmit = event => {
  event.preventDefault()
  const values = Object.fromEntries(new FormData(event.currentTarget))
  void action(event.submitter, async () => {
    await api('/batches', 'POST', {
      name: values.name, brand: values.brand, category: values.category, dateType: values.dateType,
      pricePaise: Math.round(Number(values.price) * 100), originalPaise: Math.round(Number(values.original) * 100),
      stock: Number(values.stock), dateAt: Date.parse(values.dateAt + ':00+05:30'),
      pickupUntil: Date.parse(values.pickupUntil + ':00+05:30'),
    })
    element('listing').reset()
    await loadStock()
    status('Batch published.')
  })
}
const scan = element('scan')
if ('BarcodeDetector' in window && navigator.mediaDevices?.getUserMedia) {
  scan.hidden = false
  let stream
  const video = element('camera')
  function stop() {
    stream?.getTracks().forEach(track => track.stop())
    stream = undefined
    video.hidden = true
    scan.textContent = 'Scan QR'
  }
  addEventListener('pagehide', stop)
  scan.onclick = async () => {
    if (stream) return stop()
    scan.disabled = true
    try {
      const detector = new BarcodeDetector({ formats: ['qr_code'] })
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } })
      video.srcObject = stream
      video.hidden = false
      await video.play()
      scan.textContent = 'Stop scan'
      async function frame() {
        if (!stream) return
        try {
          const codes = await detector.detect(video)
          const pickup = codes.find(item => /^[0-9a-f]{64}$/.test(item.rawValue))
          if (pickup) {
            element('code').value = pickup.rawValue
            stop()
            status('Code scanned. Confirm to redeem this pickup.')
            return
          }
          setTimeout(frame, 150)
        } catch {
          stop()
          status('Scan failed. Enter the pickup code manually.')
        }
      }
      void frame()
    } catch {
      stop()
      status('Camera unavailable. Enter the pickup code manually.')
    } finally { scan.disabled = false }
  }
}
</script>
</html>`
