import { logoUrl } from './brand.js'

export const operatorPage = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>LastCart Operator</title>
<link rel="icon" type="image/png" href="${logoUrl}">
<style>
:root{color-scheme:dark;font:16px system-ui;color:#f2f1e8;background:#080908}
body{max-width:56rem;margin:auto;padding:1.5rem}
section{padding:1.25rem 0;border-bottom:1px solid #363a2e}
h1{font-size:clamp(1.8rem,6vw,3rem);margin:.4em 0}
h2{margin:.2em 0 .6em}
input,button{font:inherit;padding:.6em .8em;color:inherit;background:#151711;border:1px solid #363a2e}
button{background:#c8e337;color:#080908;font-weight:700;cursor:pointer}
button.danger{background:#ff6742;color:#080908}
button.secondary{background:#2a3020;color:#f2f1e8}
button:disabled{opacity:.55;cursor:wait}
.row{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}
.card{background:#151711;border:1px solid #363a2e;padding:.9rem;margin:.6rem 0;display:grid;gap:.45rem}
#status{color:#c8e337;min-height:1.4em}
small{color:#a2a597}
</style>
<main>
<h1 class="row"><img src="${logoUrl}" width="44" height="44" alt="">LASTCART OPERATOR</h1>
<form id="auth" class="row">
  <label>Operator key <input id="key" type="password" required autocomplete="off"></label>
  <button>Load queue</button>
</form>
<p id="status" role="status" aria-live="polite"></p>
<section>
  <h2>Pending UPI payments</h2>
  <div id="upi-requests"></div>
</section>
<section>
  <h2>Pending listings</h2>
  <div id="listings"></div>
</section>
<section>
  <h2>Merchant applications</h2>
  <div id="apps"></div>
</section>
<section>
  <h2>Merchant keys</h2>
  <form id="keys-form" class="row">
    <label>Shop ID <input id="shop-id" placeholder="optional"></label>
    <button class="secondary">Load keys</button>
  </form>
  <div id="keys"></div>
</section>
<section>
  <h2>Shops</h2>
  <div id="shops"></div>
</section>
</main>
<script>
const el = id => document.getElementById(id)
const status = msg => { el('status').textContent = msg }
const headers = () => ({ Authorization: 'Bearer ' + el('key').value.trim(), 'Content-Type': 'application/json' })
async function api(path, method = 'GET', body) {
  const res = await fetch('/v1/operator' + path, { method, headers: headers(), body: body && JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'request_failed')
  return data
}
function item(title, meta, actions, extra = null) {
  const box = document.createElement('div')
  box.className = 'card'
  const h = document.createElement('strong')
  h.textContent = title
  const p = document.createElement('small')
  p.textContent = meta
  const bar = document.createElement('div')
  bar.className = 'row'
  for (const [label, cls, fn] of actions) {
    const btn = document.createElement('button')
    btn.textContent = label
    if (cls) btn.className = cls
    btn.onclick = async () => {
      btn.disabled = true
      try { await fn() } catch (e) { status('Error: ' + e.message) } finally { btn.disabled = false }
    }
    bar.append(btn)
  }
  box.append(h, p)
  if (extra) box.append(extra)
  box.append(bar)
  return box
}
async function loadQueue() {
  const [upiReqs, listings, apps, shops] = await Promise.all([api('/billing/upi-requests'), api('/listing-review'), api('/merchant-applications'), api('/shops')])
  el('upi-requests').replaceChildren(...(upiReqs.items.length ? upiReqs.items.map(u => {
    const inr = '₹' + (Number(u.amountPaise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })
    return item(
      inr + ' · ' + u.shopName + ' (' + u.plan + ')',
      'UTR: ' + u.utr + ' · Ref: ' + u.noteRef + ' · To: ' + u.upiVpa + ' · Owner: ' + (u.ownerEmail || u.ownerUserId),
      [
        ['Approve & Activate', '', async () => { await api('/billing/upi-requests/' + encodeURIComponent(u.id) + '/review', 'POST', { decision: 'approved' }); status('Activated ' + u.plan + ' for ' + u.shopName); await loadQueue() }],
        ['Reject', 'danger', async () => { await api('/billing/upi-requests/' + encodeURIComponent(u.id) + '/review', 'POST', { decision: 'rejected' }); status('Rejected UTR ' + u.utr); await loadQueue() }],
      ]
    )
  }) : [Object.assign(document.createElement('small'), { textContent: 'No pending UPI payments.' })]))
  el('listings').replaceChildren(...(listings.items.length ? listings.items.map(b => {
    let preview = null
    if (b.imagePath) {
      preview = document.createElement('img')
      preview.width = 140
      preview.height = 96
      preview.alt = b.name
      preview.style.cssText = 'object-fit:cover;border-radius:6px;border:1px solid #363a2e;background:#080908'
      fetch(b.imagePath, { headers: headers() }).then(r => r.ok ? r.blob() : null).then(blob => {
        if (blob) preview.src = URL.createObjectURL(blob)
      }).catch(() => {})
    }
    return item(b.name + ' · ' + b.shop, [b.category, b.brand, b.description, b.notes].filter(Boolean).join(' · '), [
      ['Approve', '', async () => { await api('/listing-review/' + encodeURIComponent(b.id), 'POST', { decision: 'approved' }); status('Approved ' + b.name); await loadQueue() }],
      ['Reject', 'danger', async () => { await api('/listing-review/' + encodeURIComponent(b.id), 'POST', { decision: 'rejected' }); status('Rejected ' + b.name); await loadQueue() }],
    ], preview)
  }) : [Object.assign(document.createElement('small'), { textContent: 'No pending listings.' })]))
  el('apps').replaceChildren(...(apps.items.length ? apps.items.map(a =>
    item(a.name + ' · ' + a.locality, a.email + ' · ' + a.phone + ' · matched=' + a.locationMatched, [
      ['Approve', '', async () => { await api('/merchant-applications/' + encodeURIComponent(a.id) + '/review', 'POST', { decision: 'approved' }); status('Approved ' + a.name); await loadQueue() }],
      ['Reject', 'danger', async () => { await api('/merchant-applications/' + encodeURIComponent(a.id) + '/review', 'POST', { decision: 'rejected' }); status('Rejected ' + a.name); await loadQueue() }],
    ])
  ) : [Object.assign(document.createElement('small'), { textContent: 'No pending applications.' })]))
  el('shops').replaceChildren(...(shops.items.length ? shops.items.map(s =>
    item(s.name + ' · ' + s.locality, 'id=' + s.id + ' · verified=' + Boolean(s.verified) + ' · live=' + s.liveBatches, s.verified ? [
      ['Suspend shop', 'danger', async () => {
        if (!confirm('Suspend ' + s.name + ', hide all its listings, cancel active pickups, and revoke its keys?')) return
        await api('/shops/' + encodeURIComponent(s.id) + '/suspend', 'POST')
        status('Suspended ' + s.name)
        await loadQueue()
        await loadKeys()
      }],
    ] : [])
  ) : [Object.assign(document.createElement('small'), { textContent: 'No shops found.' })]))
}
async function loadKeys() {
  const shop = el('shop-id').value.trim()
  const data = await api('/merchant-credentials' + (shop ? '?shopId=' + encodeURIComponent(shop) : ''))
  el('keys').replaceChildren(...(data.items.length ? data.items.map(k =>
    item(k.label + ' (' + k.shopId + ')', 'prefix=' + k.keyPrefix + ' · ' + (k.revokedAt ? 'revoked' : 'active'), k.revokedAt ? [] : [
      ['Revoke', 'danger', async () => {
        if (!confirm('Revoke this key immediately?')) return
        await api('/merchant-access/revoke', 'POST', { keyPrefix: k.keyPrefix, shopId: k.shopId })
        status('Key revoked.')
        await loadKeys()
      }],
    ])
  ) : [Object.assign(document.createElement('small'), { textContent: 'No credentials found.' })]))
}
el('auth').onsubmit = async e => {
  e.preventDefault()
  const btn = e.submitter
  if (btn) btn.disabled = true
  try { await loadQueue(); await loadKeys(); status('Loaded.') } catch (err) { status('Error: ' + err.message) } finally { if (btn) btn.disabled = false }
}
el('keys-form').onsubmit = async e => {
  e.preventDefault()
  const btn = e.submitter
  if (btn) btn.disabled = true
  try { await loadKeys(); status('Keys loaded.') } catch (err) { status('Error: ' + err.message) } finally { if (btn) btn.disabled = false }
}
</script>
</html>`
