import { logoUrl } from './brand.js'

function esc(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatInr(paise) {
  return '₹' + (Number(paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })
}

function formatIst(ms) {
  if (!ms) return 'No expiry (listing credit)'
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
    }).format(new Date(ms)) + ' IST'
  } catch {
    return new Date(ms).toISOString()
  }
}

const planTitle = {
  monthly: 'Pro Monthly Plan (30 Days Unlimited)',
  yearly: 'Pro Yearly Plan (365 Days Unlimited)',
  item: 'Single Listing Credit (Never Expires)',
}

export function renderBillingPortalPage({
  session, portalToken, razorpayKeyId = '',
}) {
  if (!session) {
    return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Billing Session Not Found — LastCart</title>
<link rel="icon" type="image/png" href="${logoUrl}">
<style>body{background:#090b08;color:#f2f1e8;font:16px system-ui,-apple-system,sans-serif;max-width:34rem;margin:3rem auto;padding:1.25rem}
.card{background:#141711;border-radius:16px;padding:1.25rem}h1{color:#ff825b;margin:1rem 0 .5rem;font-size:1.5rem}p{color:#aaa;line-height:1.5}
a.btn{display:inline-block;margin-top:1rem;padding:.85rem 1.25rem;border-radius:12px;background:#c8e337;color:#080908;font-weight:700;text-decoration:none}</style>
<img src="${logoUrl}" width="52" height="52" alt="LastCart">
<div class="card"><h1>Session not found</h1><p>Open LastCart and tap Pay on Web Portal from your Shopkeeper Billing tab to start a fresh verified checkout session.</p>
<a class="btn" href="lastcart://shopkeeper">Return to LastCart</a></div></html>`
  }

  const returnHref = esc(session.returnUrl || 'lastcart://shopkeeper?billing=paid')
  const shopDisplay = `${esc(session.shopName)}${session.shopLocality ? ` · ${esc(session.shopLocality)}` : ''}`
  const profileDisplay = esc(session.ownerEmail || session.ownerUserId)
  const priceDisplay = esc(formatInr(session.amountPaise))
  const validityText = session.durationDays
    ? `${session.durationDays} days (valid until ${formatIst(session.grantedExpiresAt || session.projectedActiveUntil)})`
    : '1 paid listing credit (never expires until used)'

  if (session.status === 'paid') {
    return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Plan Active — LastCart</title>
<link rel="icon" type="image/png" href="${logoUrl}">
<style>body{background:#090b08;color:#f2f1e8;font:16px system-ui,-apple-system,sans-serif;max-width:34rem;margin:2.5rem auto;padding:1.25rem}
.card{background:#141711;border-radius:16px;padding:1.25rem;display:grid;gap:.85rem}
h1{color:#c8e337;margin:0;font-size:1.5rem}.row{display:flex;justify-content:space-between;gap:.75rem;font-size:.92rem}.k{color:#aaae9f}.v{font-weight:700;text-align:right}
a.btn{display:block;text-align:center;margin-top:.5rem;padding:.9rem 1.25rem;border-radius:12px;background:#c8e337;color:#080908;font-weight:800;text-decoration:none}</style>
<img src="${logoUrl}" width="52" height="52" alt="LastCart" style="margin-bottom:1rem">
<div class="card">
<h1>Subscription confirmed</h1>
<div class="row"><span class="k">Profile</span><span class="v">${profileDisplay}</span></div>
<div class="row"><span class="k">Shop</span><span class="v">${shopDisplay}</span></div>
<div class="row"><span class="k">Plan</span><span class="v">${esc(planTitle[session.plan] || session.plan)}</span></div>
<div class="row"><span class="k">Amount paid</span><span class="v">${priceDisplay}</span></div>
<div class="row"><span class="k">Valid until</span><span class="v">${esc(formatIst(session.grantedExpiresAt))}</span></div>
<a class="btn" href="${returnHref}">Return to LastCart App</a>
</div></html>`
  }

  if (session.expired) {
    return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Checkout Expired — LastCart</title>
<link rel="icon" type="image/png" href="${logoUrl}">
<style>body{background:#090b08;color:#f2f1e8;font:16px system-ui,-apple-system,sans-serif;max-width:34rem;margin:2.5rem auto;padding:1.25rem}
.card{background:#141711;border-radius:16px;padding:1.25rem;display:grid;gap:.85rem}
h1{color:#ff825b;margin:0;font-size:1.5rem}p{color:#aaae9f;line-height:1.5;margin:0}
a.btn{display:block;text-align:center;margin-top:.5rem;padding:.9rem 1.25rem;border-radius:12px;background:#c8e337;color:#080908;font-weight:800;text-decoration:none}</style>
<img src="${logoUrl}" width="52" height="52" alt="LastCart" style="margin-bottom:1rem">
<div class="card">
<h1>Checkout link expired</h1>
<p>For your security, checkout links expire after 15 minutes. Return to the LastCart Shopkeeper Billing tab to open a fresh link for ${shopDisplay}.</p>
<a class="btn" href="${returnHref}">Return to LastCart App</a>
</div></html>`
  }

  const ready = Boolean(razorpayKeyId && session.gateway === 'razorpay' && (session.gatewayOrderId || session.gatewaySubscriptionId))
  const isAutopay = Boolean(session.gatewaySubscriptionId)
  const clientConfig = JSON.stringify({
    keyId: razorpayKeyId,
    orderId: session.gatewayOrderId || '',
    subscriptionId: session.gatewaySubscriptionId || '',
    amountPaise: session.amountPaise,
    shopName: session.shopName,
    ownerEmail: session.ownerEmail || '',
    planLabel: planTitle[session.plan] || session.plan,
    sessionToken: portalToken,
    returnUrl: session.returnUrl || 'lastcart://shopkeeper?billing=paid',
  }).replace(/</g, '\\u003c')

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Shopkeeper Web Billing — LastCart</title>
<link rel="icon" type="image/png" href="${logoUrl}">
<style>
body{background:#090b08;color:#f2f1e8;font:16px system-ui,-apple-system,sans-serif;max-width:34rem;margin:2rem auto;padding:1.25rem}
.card{background:#141711;border-radius:16px;padding:1.25rem;display:grid;gap:.9rem}
.pill{display:inline-block;padding:.3rem .65rem;border-radius:999px;background:#1f1a36;color:#bcabff;font-size:.75rem;font-weight:700;letter-spacing:.05em;width:fit-content}
h1{margin:0;font-size:1.55rem;color:#c8e337}
.box{background:#1b1f16;border-radius:12px;padding:.9rem;display:grid;gap:.55rem}
.row{display:flex;justify-content:space-between;gap:.75rem;font-size:.92rem}.k{color:#aaae9f}.v{font-weight:700;text-align:right;word-break:break-word}
button{width:100%;padding:.95rem 1.25rem;border-radius:12px;border:0;background:#c8e337;color:#080908;font:inherit;font-weight:800;cursor:pointer}
button:disabled{opacity:.55;cursor:not-allowed}
a.sec{display:block;text-align:center;padding:.85rem 1.25rem;border-radius:12px;background:#252a1e;color:#f2f1e8;font-weight:700;text-decoration:none}
.note{font-size:.86rem;color:#aaae9f;line-height:1.45;margin:0}.err{color:#ff825b;font-weight:700}.ok{color:#c8e337;font-weight:700}
</style>
<img src="${logoUrl}" width="52" height="52" alt="LastCart" style="margin-bottom:1rem">
<div class="card">
  <span class="pill">${isAutopay ? 'UPI AUTOPAY · WEB BILLING PORTAL' : 'VERIFIED WEB BILLING PORTAL'}</span>
  <h1>${esc(planTitle[session.plan] || session.plan)}</h1>
  <div class="box">
    <div class="row"><span class="k">Account profile</span><span class="v">${profileDisplay}</span></div>
    <div class="row"><span class="k">Shop</span><span class="v">${shopDisplay}</span></div>
    <div class="row"><span class="k">Shop ID</span><span class="v">${esc(session.shopId)}</span></div>
    <div class="row"><span class="k">Amount</span><span class="v">${priceDisplay}</span></div>
    <div class="row"><span class="k">Grants</span><span class="v">${esc(validityText)}</span></div>
  </div>
  ${ready
    ? `<button id="payBtn" type="button">${isAutopay ? `Set up ${priceDisplay} UPI Autopay / Pay` : `Pay ${priceDisplay} securely with Razorpay`}</button>
       <p id="status" class="note" role="status" aria-live="polite">Your subscription activates on this exact profile and shop immediately after Razorpay payment verification.</p>`
    : `<p class="err">Razorpay UPI Autopay is currently on hold pending merchant KYC &amp; API key activation. No charge was made.</p>`}
  <a id="returnBtn" class="sec" href="${returnHref}">Return to LastCart App</a>
</div>
${ready ? `<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
<script>
const cfg = ${clientConfig};
const payBtn = document.getElementById('payBtn');
const statusEl = document.getElementById('status');
const returnBtn = document.getElementById('returnBtn');
function launchCheckout() {
  if (!window.Razorpay) {
    statusEl.className = 'err';
    statusEl.textContent = 'Payment script is still loading. Check your network and tap Pay again.';
    return;
  }
  payBtn.disabled = true;
  const rzp = new window.Razorpay({
    key: cfg.keyId,
    ...(cfg.subscriptionId
      ? { subscription_id: cfg.subscriptionId }
      : { order_id: cfg.orderId, amount: cfg.amountPaise, currency: 'INR' }),
    name: 'LastCart',
    description: cfg.planLabel + ' — ' + cfg.shopName,
    prefill: { email: cfg.ownerEmail },
    readonly: { email: true },
    theme: { color: '#c8e337' },
    modal: {
      ondismiss: () => { payBtn.disabled = false; }
    },
    handler: async response => {
      statusEl.className = 'note';
      statusEl.textContent = 'Verifying payment signature and activating subscription…';
      try {
        const res = await fetch('/billing/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionToken: cfg.sessionToken,
            ...(response.razorpay_order_id ? { razorpay_order_id: response.razorpay_order_id } : {}),
            ...(response.razorpay_subscription_id ? { razorpay_subscription_id: response.razorpay_subscription_id } : {}),
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          }),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          payBtn.disabled = false;
          statusEl.className = 'err';
          statusEl.textContent = body?.error || 'Could not verify payment. Please return to the app and refresh Billing.';
          return;
        }
        statusEl.className = 'ok';
        statusEl.textContent = 'Payment verified and subscription activated! Returning to LastCart…';
        payBtn.hidden = true;
        returnBtn.textContent = 'Open LastCart App';
        setTimeout(() => { location.href = body?.returnUrl || cfg.returnUrl; }, 700);
      } catch {
        payBtn.disabled = false;
        statusEl.className = 'err';
        statusEl.textContent = 'Network error while verifying payment. Return to LastCart or refresh this page.';
      }
    }
  });
  rzp.open();
}
payBtn.onclick = launchCheckout;
</script>` : ''}
</html>`
}
