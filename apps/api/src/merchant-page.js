import { indiaDistrictsByState, indiaStatesAndTerritories } from '@lastcart/shared'
import { logoUrl } from './brand.js'
import { termsVersion } from './terms.js'

export const merchantPage = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>LastCart Merchant</title>
<link rel="icon" type="image/png" href="${logoUrl}">
<style>
:root{color-scheme:dark;font:16px system-ui;color:#f2f1e8;background:#080908}
[hidden]{display:none!important}
body{max-width:52rem;margin:auto;padding:1.5rem}section{padding:1.3rem 0;border-bottom:1px solid #363a2e}
h1{font-size:clamp(2rem,7vw,4rem);line-height:.92;margin:.5em 0}
h2{margin:.2em 0 .7em}small{color:#a2a597}button,input,select{font:inherit;padding:.65em;color:inherit;background:#151711;border:1px solid #363a2e;min-width:0}
button{background:#c8e337;color:#080908;font-weight:700;cursor:pointer}
textarea{font:inherit;padding:.65em;color:inherit;background:#151711;border:1px solid #363a2e;resize:vertical} .sold-out{background:#ff825b;color:#080908;padding:.7em 1em;border:0;border-radius:.45rem} .listing-copy{display:grid;gap:.7em;margin-bottom:1rem}
button:disabled{opacity:.55;cursor:wait}.row{display:flex;flex-wrap:wrap;align-items:center;gap:.55em}
.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(11rem,1fr));gap:.75rem;margin-bottom:1rem}
label{display:grid;gap:.3rem}li{padding:.55rem 0}pre{white-space:pre-wrap}
#status{min-height:1.5em;color:#c8e337}video{width:min(100%,22rem);margin-top:.8rem}
</style>
<main>
<h1 class="row"><img src="${logoUrl}" width="54" height="54" alt="">LASTCART MERCHANT</h1>
<section id="accounts" hidden>
  <h2>Merchant account</h2>
  <form id="merchant-login" class="row" hidden>
    <label>Email<input type="email" name="email" autocomplete="username" required></label>
    <label>Password<input type="password" name="password" autocomplete="current-password" required></label>
    <button>Sign in</button>
  </form>
  <button id="merchant-google" type="button" hidden>Continue with Google</button>
  <div id="merchant-session" hidden>
    <p>Signed in as <strong id="merchant-email"></strong></p>
    <div class="row">
      <button id="merchant-exit" type="button">Sign out</button>
      <button id="merchant-switch" type="button" hidden>Switch account</button>
    </div>
  </div>
  <label id="shop-picker" hidden>Active shop<select id="active-shop"></select></label>
  <p id="applications"></p>
  <details id="onboarding" hidden><summary>Register a shop</summary>
    <form id="apply">
      <div class="fields">
        <label>Shop name<input name="name" required maxlength="80"></label>
        <label>State / Union Territory<select name="state" autocomplete="address-level1" required>
          <option value="">Select a state or union territory</option>
          ${indiaStatesAndTerritories.map(state => '<option>' + state + '</option>').join('')}
        </select></label>
        <label>District<select name="district" required disabled><option value="">Select a state first</option></select></label>
        <label>City<input name="city" autocomplete="address-level2" maxlength="80" required></label>
        <label>Area / neighbourhood (optional)<input name="area" autocomplete="address-level3" maxlength="80"></label>
        <label>Street / road<input name="street" autocomplete="address-line2" maxlength="120" required></label>
        <label>Shop number / building<input name="shopNumber" autocomplete="address-line1" maxlength="50" required></label>
        <label>PIN code<input name="pin" autocomplete="postal-code" inputmode="numeric" maxlength="12" required></label>
        <label>Contact phone<input name="phone" autocomplete="tel" type="tel" maxlength="28" required></label>
      </div>
      <div id="challenge"></div>
      <label class="row"><input type="checkbox" name="termsVersion" value="${termsVersion}" required> I agree to the <a href="/terms" target="_blank" rel="noopener">shopkeeper terms</a>.</label>
      <button>Create shop</button>
    </form>
  </details>
</section>
<p id="status" role="status" aria-live="polite"></p>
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
<section id="billing" hidden>
  <h2>Billing</h2>
  <p id="billing-balance"></p>
  <ul id="billing-plans"></ul>
  <small>Online checkout is not available yet.</small>
  <button id="retry-location" type="button">Retry address match</button>
</section>
<section>
  <h2>List a batch</h2>
  <form id="listing">
    <div class="fields">
      <label>Product name<input name="name" required maxlength="90"></label>
      <label>Brand<input name="brand" maxlength="60" required></label>
      <label>Category<select name="category"><option>Bakery</option><option>Produce</option><option>Dairy</option><option>Pantry</option><option>Other</option></select></label>
      <label>Discounted price (₹)<input name="price" type="number" min=".01" step=".01" required></label>
      <label>MRP (₹)<input name="original" type="number" min=".01" step=".01" required></label>
      <label>Inventory (whole pieces)<input name="stock" type="number" min="1" max="9999" step="1" required></label>
      <label>Batch date type<select name="dateType"><option>Use by</option><option>Best before</option></select></label>
      <label>Expiry date and time (IST)<input name="dateAt" type="datetime-local" required></label>

    </div>
    <div class="listing-copy">
      <label>Description (optional)<textarea name="description" rows="3" maxlength="420"></textarea></label>
      <label>Notes for shoppers (optional)<textarea name="notes" rows="2" maxlength="220" placeholder="For example, keep refrigerated or ask about allergens"></textarea></label>
      <small>Listings need a discount that rounds up to at least 15%. Your shop address and contact phone will appear on the listing when available.</small>
    </div>
    <label class="row"><input type="checkbox" name="termsVersion" value="${termsVersion}" required> I confirm this is lawful food and accept the <a href="/terms" target="_blank" rel="noopener">listing terms</a>.</label>
    <button>Submit for review</button>
  </form>
</section>
<section>
  <form id="connect" class="row">
    <label>Shop access key (only if applicable)<input id="key" type="password" required autocomplete="off"></label>
    <button>Load inventory</button>
  </form>
</section>
</main>
<script>
const element = id => document.getElementById(id)
let accountToken
let browserAccount = false
let googleAvailable = false

function showSignedIn(email) {
  element('merchant-email').textContent = email
  element('merchant-login').hidden = true
  element('merchant-google').hidden = true
  element('merchant-session').hidden = false
  element('merchant-switch').hidden = !googleAvailable
}
let challengeWidget
const accountHeaders = () => accountToken
  ? { Authorization: 'Bearer ' + accountToken }
  : { 'X-LastCart-Session': '1' }
const authorization = () => {
  const shop = element('active-shop').value
  return (accountToken || browserAccount) && shop ? { ...accountHeaders(), 'X-LastCart-Shop': shop }
    : { Authorization: 'Bearer ' + element('key').value.trim() }
}
const status = message => { element('status').textContent = message }
const readable = error => ({
  invalid_application: 'Check the shop setup form and try again.',
  invalid_shop_name: 'Enter a shop name with at least 2 characters.',
  invalid_shop_number: 'Enter a shop number or building name.',
  invalid_shop_street: 'Enter a street or road name with at least 2 characters.',
  invalid_shop_area: 'Use 80 characters or fewer for the area.',
  invalid_shop_city: 'Enter a city with at least 2 characters.',
  invalid_shop_district: 'Select a district in the chosen state or union territory.',
  invalid_shop_state: 'Select an Indian state or union territory.',
  invalid_shop_pin: 'Enter a 6-digit PIN code that does not start with zero.',
  invalid_shop_phone: 'Enter a valid phone number, such as 9876543210 or +91 98765 43210.',
  invalid_shop_terms: 'Accept the current shopkeeper terms and try again.',
  merchant_required: 'The account details or shop access key could not be verified.',
  google_sign_in_failed: 'Google sign-in is unavailable. Try again or use email.',
  sign_out_failed: 'Could not sign out. Try again.',
  merchant_not_configured: 'The merchant console needs a shop key on the server.',
  pickup_unavailable: 'This pickup has expired, was already collected, or belongs to another shop.',
  listing_plan_required: 'Your free listings are used up. See Billing for plan options.',
  prohibited_listing: 'This listing was blocked. LastCart accepts lawful food listings only.',
  shop_address_not_matched: 'Your shop address could not be matched. Try again under Billing.',
  discount_too_low: 'Discount must round up to at least 15% off MRP.',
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
const rupees = paise => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(paise / 100)
async function loadStock() {
  const [{ items }, billing] = await Promise.all([api('/batches'), api('/billing')])
  element('billing').hidden = false
  element('billing-balance').textContent = billing.pro
    ? 'Pro plan · Unlimited listings · Active until ' + new Date(billing.activeUntil).toLocaleDateString('en-IN')
    : (billing.freeRemaining + billing.credits) + ' listings remaining · ' + billing.freeRemaining + ' free · ' + billing.credits + ' paid credits'
  const planLabels = { monthly: 'Monthly Pro · Unlimited listings · 30 days', yearly: 'Yearly Pro · Unlimited listings · 365 days', item: 'One listing credit' }
  element('billing-plans').replaceChildren(...Object.entries(billing.plans).map(([key, plan]) => {
    const row = document.createElement('li')
    row.textContent = planLabels[key] + ' · ' + rupees(plan.pricePaise)
    return row
  }))
  element('stock').replaceChildren(...items.map(item => {
    const row = document.createElement('li')
    row.className = 'row'
    const text = document.createElement('span')
    text.textContent = item.name + ' · ' + item.stock + ' available' + (item.suspended ? (item.stock ? ' · suspended' : ' · sold out') : item.moderationStatus === 'pending' ? ' · awaiting review' : item.moderationStatus === 'rejected' ? ' · rejected' : ' · published')
    row.append(text)
    if (item.suspended || item.moderationStatus === 'rejected') return row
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
    const suspend = document.createElement('button')
    suspend.textContent = 'Mark sold out'
    suspend.className = 'sold-out'
    suspend.onclick = () => {
      if (!confirm('Mark this batch sold out, remove it from shoppers, and cancel any outstanding pickups?')) return
      void action(suspend, async () => {
        await api('/batches/' + item.id + '/sold-out', 'POST')
        await loadStock()
        status('Marked sold out. Shoppers can no longer see this batch.')
      })
    }
    row.append(suspend)
    return row
  }))
}
async function customer(path, body) {
  const response = await fetch('/v1/customer/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...accountHeaders(), 'Content-Type': 'application/json' },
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
  else {
    element('stock').replaceChildren()
    element('billing').hidden = true
  }
}
fetch('/v1/capabilities').then(response => response.json()).then(data => {
  googleAvailable = data.googleAuth
  element('accounts').hidden = !data.accounts
  element('merchant-login').hidden = !data.emailAuth
  element('merchant-google').hidden = !data.googleAuth
  if (data.accounts) {
    void customer('account').then(async ({ email }) => {
      if (!email || accountToken) return
      browserAccount = true
      showSignedIn(email)
      await loadApplications()
      status('')
    }).catch(() => {})
  }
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
async function startGoogleSignIn(switchAccount = false) {
  const response = await fetch('/api/auth/sign-in/social', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'google', callbackURL: '/merchant', errorCallbackURL: '/merchant?google=failed' }),
  })
  const result = await response.json()
  if (!response.ok || !result.url) throw new Error('google_sign_in_failed')
  const target = new URL(result.url)
  if (target.origin !== 'https://accounts.google.com') throw new Error('google_sign_in_failed')
  if (switchAccount) target.searchParams.set('prompt', 'select_account')
  location.assign(target.href)
}
async function signOutMerchant() {
  const response = await fetch('/api/auth/sign-out', { method: 'POST', headers: accountHeaders() })
  if (!response.ok) throw new Error('sign_out_failed')
  accountToken = undefined
  browserAccount = false
}
element('merchant-google').onclick = event => {
  void action(event.currentTarget, () => startGoogleSignIn())
}
element('merchant-switch').onclick = event => {
  void action(event.currentTarget, async () => {
    const signOutButton = element('merchant-exit')
    signOutButton.disabled = true
    try {
      await signOutMerchant()
      try { await startGoogleSignIn(true) }
      catch { location.assign('/merchant?google=failed') }
    } finally {
      signOutButton.disabled = false
    }
  })
}
if (new URLSearchParams(location.search).get('google') === 'failed') {
  status('Google sign-in could not be completed. Try again or use the account’s original sign-in method.')
}
element('merchant-exit').onclick = event => {
  void action(event.currentTarget, async () => {
    await signOutMerchant()
    location.assign('/merchant')
  })
}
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
    const { user } = await response.json()
    showSignedIn(user.email)
    form.reset()
    await loadApplications()
    status('')
  })
}
const shopForm = element('apply')
const districtsByState = ${JSON.stringify(indiaDistrictsByState).replaceAll('<', '\\u003c')}
function updateShopDistricts() {
  const districts = districtsByState[shopForm.elements.state.value] || []
  const select = shopForm.elements.district
  select.replaceChildren(new Option(districts.length ? 'Select a district' : 'Select a state first', ''),
    ...districts.map(district => new Option(district, district)))
  select.disabled = districts.length === 0
}
shopForm.elements.state.onchange = updateShopDistricts
element('apply').onsubmit = event => {
  event.preventDefault()
  const form = event.currentTarget
  const data = Object.fromEntries(new FormData(form))
  void action(event.submitter, async () => {
    let application
    try {
      const challenge = challengeWidget === undefined ? undefined : window.turnstile.getResponse(challengeWidget) || undefined
      application = await customer('merchant-application', { ...data, challenge })
    } finally {
      if (challengeWidget !== undefined) window.turnstile.reset(challengeWidget)
    }
    form.reset()
    updateShopDistricts()
    await loadApplications()
    status(application.locationMatched ? 'Shop created. You can submit your first listing.' : 'Shop created. Retry the address match before submitting listings.')
  })
}
element('connect').onsubmit = event => {
  event.preventDefault()
  accountToken = undefined
  browserAccount = false
  element('merchant-exit').hidden = true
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
element('retry-location').onclick = event => {
  void action(event.currentTarget, async () => {
    await api('/location', 'POST')
    status('Shop location matched.')
  })
}
element('listing').onsubmit = event => {
  event.preventDefault()
  const values = Object.fromEntries(new FormData(event.currentTarget))
  void action(event.submitter, async () => {
    const expiresAt = Date.parse(values.dateAt + ':00+05:30')
    await api('/batches', 'POST', {
      name: values.name, brand: values.brand, description: values.description, notes: values.notes, showContact: true, category: values.category, dateType: values.dateType, termsVersion: values.termsVersion,
      pricePaise: Math.round(Number(values.price) * 100), originalPaise: Math.round(Number(values.original) * 100),
      stock: Number(values.stock), dateAt: expiresAt, pickupUntil: expiresAt,
    })
    element('listing').reset()
    await loadStock()
    status('Listing submitted for review.')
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
