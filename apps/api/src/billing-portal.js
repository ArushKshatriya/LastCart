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
  const upiReady = !ready && Boolean(session.directUpi?.vpa)
  const isAutopay = Boolean(session.gatewaySubscriptionId)
  const upiReq = session.upiRequest || null
  const qrDataUri = session.directUpi?.qrSvg
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(session.directUpi.qrSvg)}`
    : ''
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
    upiVpa: session.directUpi?.vpa || '',
    upiNumber: session.directUpi?.number || '',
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
.row{display:flex;justify-content:space-between;align-items:center;gap:.75rem;font-size:.92rem}.k{color:#aaae9f}.v{font-weight:700;text-align:right;word-break:break-word}
button,a.btn{width:100%;display:block;box-sizing:border-box;text-align:center;padding:.95rem 1.25rem;border-radius:12px;border:0;background:#c8e337;color:#080908;font:inherit;font-weight:800;cursor:pointer;text-decoration:none}
button.mini{width:auto;padding:.35rem .65rem;border-radius:8px;background:#2a3022;color:#f2f1e8;font-size:.78rem;font-weight:700}
button:disabled{opacity:.55;cursor:not-allowed}
a.sec{display:block;text-align:center;padding:.85rem 1.25rem;border-radius:12px;background:#252a1e;color:#f2f1e8;font-weight:700;text-decoration:none}
.qrWrap{background:#ffffff;border-radius:14px;padding:.75rem;width:fit-content;margin:.25rem auto 0;display:grid;place-items:center}
[hidden]{display:none!important}
.input{width:100%;box-sizing:border-box;padding:.85rem .95rem;border-radius:12px;border:1px solid #363c2c;background:#11140e;color:#f2f1e8;font:inherit;font-size:.95rem}
.note{font-size:.86rem;color:#aaae9f;line-height:1.45;margin:0}.err{color:#ff825b;font-weight:700}.ok{color:#c8e337;font-weight:700}
</style>
<img src="${logoUrl}" width="52" height="52" alt="LastCart" style="margin-bottom:1rem">
<div class="card">
  <span class="pill">${isAutopay ? 'UPI AUTOPAY · WEB BILLING PORTAL' : (upiReady ? 'DIRECT UPI · WEB BILLING PORTAL' : 'VERIFIED WEB BILLING PORTAL')}</span>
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
    : upiReady
      ? (upiReq && upiReq.status === 'submitted'
          ? `<div class="box">
               <div class="row"><span class="k">Payment Status</span><span class="v" style="color:#c8e337">UTR Submitted · Pending Review</span></div>
               <div class="row"><span class="k">Submitted UTR</span><span class="v">${esc(upiReq.utr)}</span></div>
               <div class="row"><span class="k">Reference</span><span class="v">${esc(upiReq.noteRef)}</span></div>
             </div>
             <p class="ok">Your UTR has been logged. Once verified, ${esc(planTitle[session.plan] || session.plan)} activates on ${shopDisplay} and you will get an email + app notification.</p>`
          : `<div class="box">
               ${qrDataUri ? `<div class="qrWrap"><img src="${qrDataUri}" width="210" height="210" alt="Scan UPI QR"></div>` : ''}
               <a class="btn" href="${esc(session.directUpi.upiUri)}">Open UPI App (${priceDisplay})</a>
               <div class="row"><span class="k">UPI ID</span><span class="v">${esc(session.directUpi.vpa)} <button type="button" class="mini" data-copy="${esc(session.directUpi.vpa)}">Copy</button></span></div>
               ${session.directUpi.number ? `<div class="row"><span class="k">UPI Number</span><span class="v">${esc(session.directUpi.number)} <button type="button" class="mini" data-copy="${esc(session.directUpi.number)}">Copy</button></span></div>` : ''}
               <div class="row"><span class="k">Ref Note</span><span class="v">${esc(session.directUpi.noteRef)}</span></div>
             </div>
             <form id="upiForm" style="display:grid;gap:.65rem">
               <input id="utrInput" class="input" type="text" minlength="8" maxlength="40" placeholder="Enter 12-digit UTR / UPI Ref No." required>
               <button id="submitUtrBtn" type="submit">Submit UTR for Verification</button>
             </form>
             <p id="status" class="note" role="status" aria-live="polite">${upiReq?.status === 'rejected' ? 'Previous UTR could not be matched. Please check and enter the exact UTR from your UPI app.' : 'Step 1: Pay ' + priceDisplay + ' via QR or UPI App. Step 2: Paste your 12-digit UTR above.'}</p>`)
      : `<p class="err">Razorpay UPI Autopay is currently on hold pending merchant KYC &amp; API key activation. No charge was made.</p>`}
  <a id="returnBtn" class="sec" href="${returnHref}">Return to LastCart App</a>
</div>
${ready ? `<script src="https://checkout.razorpay.com/v1/checkout.js"></script>` : ''}
${(ready || upiReady) ? `<script>
const cfg = ${clientConfig};
const statusEl = document.getElementById('status');
const returnBtn = document.getElementById('returnBtn');
document.querySelectorAll('button[data-copy]').forEach(btn => {
  btn.onclick = async () => {
    const val = btn.getAttribute('data-copy') || '';
    try { await navigator.clipboard.writeText(val); btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = 'Copy'; }, 1500); } catch {}
  };
});
const upiForm = document.getElementById('upiForm');
if (upiForm) {
  upiForm.onsubmit = async e => {
    e.preventDefault();
    const utr = String(document.getElementById('utrInput')?.value || '').trim();
    const subBtn = document.getElementById('submitUtrBtn');
    if (subBtn) subBtn.disabled = true;
    statusEl.className = 'note';
    statusEl.textContent = 'Submitting UTR for verification…';
    try {
      const res = await fetch('/billing/direct-upi/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionToken: cfg.sessionToken, utr }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        if (subBtn) subBtn.disabled = false;
        statusEl.className = 'err';
        statusEl.textContent = body?.error === 'utr_already_used'
          ? 'This UTR was already submitted. Check your payment history or enter the new UTR.'
          : (body?.error === 'invalid_utr' ? 'Enter a valid 8–40 character UTR / UPI reference ID.' : (body?.error || 'Could not submit UTR. Please retry.'));
        return;
      }
      statusEl.className = 'ok';
      statusEl.textContent = 'UTR ' + (body?.utr || utr) + ' submitted! Your plan activates right after payment check, with an email & push confirmation.';
      upiForm.hidden = true;
      returnBtn.textContent = 'Open LastCart App';
    } catch {
      if (subBtn) subBtn.disabled = false;
      statusEl.className = 'err';
      statusEl.textContent = 'Network error submitting UTR. Please retry.';
    }
  };
}
const payBtn = document.getElementById('payBtn');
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
if (payBtn) payBtn.onclick = launchCheckout;
</script>` : ''}
</html>`
}

const hubStyles = `
:root{color-scheme:dark;--bg:#090b08;--panel:#141711;--surface:#1b1f16;--surface2:#23281d;--text:#f2f1e8;--muted:#aaae9f;--lime:#c8e337;--limeText:#080908;--limeSoft:rgba(200,227,55,.14);--purple:#bcabff;--purpleSoft:rgba(188,171,255,.16);--coral:#ff825b;--coralSoft:rgba(255,130,91,.16)}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;-webkit-font-smoothing:antialiased}
.wrap{max-width:56rem;margin:0 auto;padding:1.5rem 1.15rem 3.5rem;display:grid;gap:1.1rem}
.topbar{display:flex;align-items:center;justify-content:space-between;gap:.8rem;flex-wrap:wrap;padding:.25rem 0}
.brand{display:flex;align-items:center;gap:.75rem;text-decoration:none;color:var(--text)}
.brand img{width:44px;height:44px;border-radius:12px}
.brandTitle{font-weight:900;font-size:1.15rem;letter-spacing:.04em}
.pill{display:inline-flex;align-items:center;gap:.35rem;padding:.32rem .72rem;border-radius:999px;font-size:.72rem;font-weight:800;letter-spacing:.06em;text-transform:uppercase;width:fit-content}
.pillLime{background:var(--lime);color:var(--limeText)}
.pillLimeSoft{background:var(--limeSoft);color:var(--lime)}
.pillPurple{background:var(--purpleSoft);color:var(--purple)}
.pillCoral{background:var(--coralSoft);color:var(--coral)}
.card{background:var(--panel);border-radius:20px;padding:1.3rem;display:grid;gap:.9rem}
.hero{background:linear-gradient(145deg,#181d12 0%,#141711 58%,#1a1626 100%);border-radius:24px;padding:1.45rem;display:grid;gap:1rem}
.heroYearly{background:linear-gradient(145deg,#1c2311 0%,#141711 65%,#221c38 100%)}
.hero h1{margin:0;font-size:clamp(1.55rem,3.4vw,2.15rem);line-height:1.12;letter-spacing:-.02em;color:var(--text)}
.sub{color:var(--muted);margin:0;font-size:.94rem}
.metaGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:.7rem}
.metaCell{background:rgba(255,255,255,.04);border-radius:14px;padding:.8rem .9rem;display:grid;gap:.2rem}
.metaK{font-size:.72rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.metaV{font-size:.95rem;font-weight:700;word-break:break-word}
.secHead{display:flex;align-items:baseline;justify-content:space-between;gap:.75rem;flex-wrap:wrap;margin-top:.35rem}
.secTitle{font-size:.76rem;font-weight:800;letter-spacing:.09em;text-transform:uppercase;color:var(--muted);margin:0}
.plansGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(235px,1fr));gap:.9rem}
.planCard{background:var(--panel);border-radius:20px;padding:1.2rem;display:flex;flex-direction:column;justify-content:space-between;gap:.9rem}
.planCardActive{background:linear-gradient(160deg,rgba(200,227,55,.16) 0%,var(--panel) 85%)}
.planTop{display:grid;gap:.55rem}
.planHead{display:flex;align-items:center;justify-content:space-between;gap:.5rem}
.planName{font-size:1rem;font-weight:800;letter-spacing:.01em}
.price{font-size:1.7rem;font-weight:900;letter-spacing:-.02em;line-height:1.1}
.priceSub{font-size:.82rem;font-weight:600;color:var(--muted)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.45rem;width:100%;padding:.85rem 1.05rem;border-radius:13px;border:0;font:inherit;font-size:.86rem;font-weight:800;letter-spacing:.02em;cursor:pointer;text-decoration:none;transition:transform .12s ease,opacity .12s ease}
.btn:active{transform:scale(.985)}
.btn:disabled{opacity:.55;cursor:not-allowed}
.btnLime{background:var(--lime);color:var(--limeText)}
.btnPurple{background:var(--purple);color:#110e1c}
.btnSurface{background:var(--surface2);color:var(--text)}
.btnCompact{width:auto;padding:.58rem .95rem;border-radius:11px;font-size:.82rem}
.banner{border-radius:16px;padding:1rem 1.15rem;display:none;gap:.35rem;font-size:.9rem;line-height:1.45}
.banner.show{display:grid}
.bannerInfo{background:var(--purpleSoft);color:#e8e2ff}
.bannerWarn{background:var(--coralSoft);color:#ffd8cc}
.bannerOk{background:var(--limeSoft);color:#ecff9b}
.histList{display:grid;gap:.6rem}
.upiPanel{background:linear-gradient(155deg,#181f12 0%,#141711 65%,#191728 100%);border:1px solid rgba(200,227,55,.28);border-radius:22px;padding:1.3rem;display:grid;gap:1rem}
.upiGrid{display:grid;grid-template-columns:auto 1fr;gap:1.1rem;align-items:center}
@media(max-width:620px){.upiGrid{grid-template-columns:1fr}}
.qrBox{background:#ffffff;border-radius:16px;padding:.75rem;display:grid;place-items:center;width:fit-content;margin:0 auto}
.copyRow{display:flex;align-items:center;justify-content:space-between;gap:.6rem;background:var(--surface);border-radius:12px;padding:.65rem .85rem;font-size:.88rem}
.utrForm{display:flex;gap:.65rem;flex-wrap:wrap;align-items:center}
.utrForm .input{flex:1;min-width:210px}
.histRow{background:var(--surface);border-radius:14px;padding:.8rem .95rem;display:flex;align-items:center;justify-content:space-between;gap:.75rem;flex-wrap:wrap}
.histActions{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap}
.histBtn{display:inline-flex;align-items:center;padding:.34rem .72rem;border-radius:10px;background:var(--surface2);color:var(--text);font-size:.76rem;font-weight:700;text-decoration:none}
.histBtnLime{background:var(--limeSoft);color:var(--lime)}
.histMain{display:grid;gap:.15rem}
.histTitle{font-weight:700;font-size:.92rem}
.histMeta{font-size:.78rem;color:var(--muted);font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
.authForm{display:grid;gap:.75rem;margin-top:.25rem}
.fieldGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:.75rem}
.field{display:grid;gap:.35rem;font-size:.78rem;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}
.input{width:100%;padding:.85rem .95rem;border-radius:12px;border:0;background:var(--surface);color:var(--text);font:inherit;font-size:.95rem}
.input:focus{outline:2px solid var(--lime);outline-offset:1px}
.authActions{display:flex;gap:.7rem;flex-wrap:wrap;align-items:center}
.shopChoices{display:grid;gap:.65rem;margin-top:.4rem}
.foot{text-align:center;color:var(--muted);font-size:.82rem;line-height:1.5;padding-top:.4rem}
`

function resolvePortalPlanMeta(overview) {
  if (!overview?.pro) {
    if ((overview?.credits ?? 0) > 0) {
      return {
        planKey: 'credits',
        label: 'Pay-Per-Item Credits',
        badge: `${overview.credits} CREDIT${overview.credits === 1 ? '' : 'S'} ACTIVE`,
        headline: `${overview.credits} non-expiring listing credit${overview.credits === 1 ? '' : 's'} ready`,
        sub: 'Each valid listing uses 1 credit. Shoppers pay you directly at counter with 0% commission.',
      }
    }
    return {
      planKey: 'free',
      label: 'Starter Free Trial',
      badge: 'FREE TIER',
      headline: `${overview?.freeRemaining ?? 0} of 3 free listings remaining`,
      sub: 'Upgrade to Pro Monthly or Pro Annual anytime for unlimited listings all month or all year.',
    }
  }
  const activePlan = overview.activePlan === 'yearly' || overview.activePlan === 'monthly'
    ? overview.activePlan
    : (overview.activeUntil && overview.activeUntil - Date.now() > 45 * 86_400_000 ? 'yearly' : 'monthly')
  if (activePlan === 'yearly') {
    return {
      planKey: 'yearly',
      label: 'Pro Annual Pass',
      badge: 'PRO ANNUAL ACTIVE',
      headline: 'Pro Yearly Pass · Unlimited listings',
      sub: overview.activeUntil
        ? `Active until ${formatIst(overview.activeUntil)}. Full year of unlimited surplus & Surprise Bag drops.`
        : 'Unlimited surplus & Surprise Bag listings all year.',
    }
  }
  return {
    planKey: 'monthly',
    label: 'Pro Monthly Pass',
    badge: 'PRO MONTHLY ACTIVE',
    headline: 'Pro Monthly Pass · Unlimited listings',
    sub: overview.activeUntil
      ? `Active until ${formatIst(overview.activeUntil)}. Unlimited daily surplus & Surprise Bag listings.`
      : 'Unlimited daily surplus & Surprise Bag listings.',
  }
}

export function renderPublicBillingLandingPage({
  billingPlans,
  emailEnabled = true,
  googleEnabled = false,
  authError = '',
  appReturnUrl = 'lastcart://shopkeeper?tab=billing',
}) {
  const mPrice = formatInr(billingPlans?.monthly?.pricePaise ?? 199900)
  const yPrice = formatInr(billingPlans?.yearly?.pricePaise ?? 1999900)
  const iPrice = formatInr(billingPlans?.item?.pricePaise ?? 4900)
  const safeReturn = esc(appReturnUrl)
  const initialBanner = authError
    ? 'Could not complete sign-in. Please sign in with your LastCart shopkeeper email or Google account.'
    : ''

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<title>LastCart Web Billing — Sign In &amp; Manage Plans</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="LastCart">
<meta property="og:title" content="LastCart Web Billing — Manage Shopkeeper Plans &amp; Receipts">
<meta property="og:description" content="Sign in with Email or Google to manage your LastCart shopkeeper listings, plans, and itemized receipts.">
<meta property="og:image" content="https://lastcart.pages.dev/og-banner.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://lastcart.pages.dev/og-banner.png">
<link rel="icon" type="image/png" href="/brand-icon.png">
<link rel="apple-touch-icon" href="/brand-icon.png">
<style>${hubStyles}</style>
<div class="wrap">
  <header class="topbar">
    <a class="brand" href="/"><img src="${logoUrl}" alt="LastCart"><span class="brandTitle">LASTCART BILLING</span></a>
    <div style="display:flex;gap:.5rem;flex-wrap:wrap;align-items:center">
      <a class="btn btnSurface btnCompact" href="/">Home</a>
      <a class="btn btnSurface btnCompact" href="/privacy">Privacy</a>
      <a class="btn btnSurface btnCompact" href="/terms">Terms</a>
      <a class="btn btnLime btnCompact" href="${safeReturn}">Open App</a>
    </div>
  </header>

  <section class="hero">
    <span class="pill pillPurple">0% COMMISSION ON STORE PICKUPS</span>
    <h1>Sign in to manage your LastCart shop plan</h1>
    <p class="sub">Use the same email or Google account you use in the LastCart app (works across iOS, Android, and desktop). Upgrades sync to your shop automatically.</p>

    <div id="authBanner" class="banner ${initialBanner ? 'show bannerWarn' : ''}" role="status" aria-live="polite">${esc(initialBanner)}</div>

    ${emailEnabled ? `
    <form id="loginForm" class="authForm">
      <div class="fieldGrid">
        <label class="field">Shopkeeper Email
          <input class="input" type="email" name="email" autocomplete="email" placeholder="you@shop.com" required>
        </label>
        <label class="field">Password
          <input class="input" type="password" name="password" autocomplete="current-password" placeholder="Enter your password" required>
        </label>
      </div>
      <div class="authActions">
        <button id="emailSignInBtn" type="submit" class="btn btnLime" style="flex:1;min-width:210px">Sign in with Email</button>
        ${googleEnabled ? '<button id="googleSignInBtn" type="button" class="btn btnPurple" style="flex:1;min-width:210px">Continue with Google</button>' : ''}
      </div>
    </form>` : (googleEnabled ? `
    <div class="authActions">
      <button id="googleSignInBtn" type="button" class="btn btnPurple" style="max-width:20rem">Continue with Google</button>
    </div>` : `
    <div style="max-width:20rem"><a class="btn btnLime" href="${safeReturn}">Open in LastCart App</a></div>`)}

    <div id="shopChoices" class="shopChoices" hidden></div>
  </section>

  <div class="secHead"><h2 class="secTitle">Available Shopkeeper Plans</h2></div>
  <section class="plansGrid">
    <article class="planCard">
      <div class="planTop">
        <div class="planHead"><span class="planName">STARTER TRIAL</span><span class="pill pillLimeSoft">INCLUDED</span></div>
        <div class="price" style="color:var(--lime)">₹0 <span class="priceSub">/ 3 listings</span></div>
        <p class="sub">Try LastCart risk-free with 3 complimentary listings and automated instant safety checks.</p>
      </div>
    </article>
    <article class="planCard">
      <div class="planTop">
        <div class="planHead"><span class="planName">PRO MONTHLY PASS</span></div>
        <div class="price" style="color:var(--lime)">${esc(mPrice)} <span class="priceSub">/ 30 days</span></div>
        <p class="sub">Unlimited daily surplus &amp; Surprise Bag listings for 30 days. Built for busy bakeries &amp; stores.</p>
      </div>
    </article>
    <article class="planCard">
      <div class="planTop">
        <div class="planHead"><span class="planName">PRO ANNUAL PASS</span><span class="pill pillPurple">BEST VALUE</span></div>
        <div class="price" style="color:var(--purple)">${esc(yPrice)} <span class="priceSub">/ 365 days</span></div>
        <p class="sub">Unlimited listings all year with maximum annual savings vs monthly billing.</p>
      </div>
    </article>
    <article class="planCard">
      <div class="planTop">
        <div class="planHead"><span class="planName">PAY-PER-ITEM CREDIT</span></div>
        <div class="price" style="color:var(--lime)">${esc(iPrice)} <span class="priceSub">/ extra listing</span></div>
        <p class="sub">Single non-expiring listing credits when you occasionally exceed the free quota.</p>
      </div>
    </article>
  </section>
  <p class="foot">Shoppers always pay you directly at your counter (Cash or UPI). LastCart never takes a cut from your store sales.</p>
</div>
<script>
const loginForm = document.getElementById('loginForm');
const emailBtn = document.getElementById('emailSignInBtn');
const googleBtn = document.getElementById('googleSignInBtn');
const banner = document.getElementById('authBanner');
const shopChoices = document.getElementById('shopChoices');

function setBanner(kind, msg) {
  banner.className = 'banner show ' + (kind === 'ok' ? 'bannerOk' : kind === 'warn' ? 'bannerWarn' : 'bannerInfo');
  banner.textContent = msg;
}

function showShopPicker(shops) {
  shopChoices.replaceChildren();
  const title = document.createElement('p');
  title.className = 'sub';
  title.textContent = 'Select which verified shop you want to manage:';
  shopChoices.appendChild(title);
  shops.forEach(shop => {
    const a = document.createElement('a');
    a.className = 'btn btnSurface';
    a.href = shop.portalUrl;
    a.textContent = shop.name + (shop.locality ? ' · ' + shop.locality : '');
    shopChoices.appendChild(a);
  });
  shopChoices.hidden = false;
}

if (loginForm) {
  loginForm.addEventListener('submit', async e => {
    e.preventDefault();
    const email = String(loginForm.email.value || '').trim();
    const password = String(loginForm.password.value || '');
    if (!email || !password) return;
    if (emailBtn) emailBtn.disabled = true;
    if (googleBtn) googleBtn.disabled = true;
    setBanner('info', 'Signing into your LastCart shopkeeper account…');
    try {
      const res = await fetch('/billing/auth/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) {
        const errMap = {
          INVALID_EMAIL_OR_PASSWORD: 'Incorrect email or password. Try again or use Google sign-in.',
          EMAIL_NOT_VERIFIED: 'Verify your email address in your inbox before signing in.',
          no_verified_shop: 'No verified shop was found for this account yet. Submit your shop in LastCart first.',
          rate_limited: 'Too many sign-in attempts. Please wait a minute and retry.',
        };
        setBanner('warn', errMap[body?.error] || 'Could not sign in right now. Check your details and retry.');
        if (emailBtn) emailBtn.disabled = false;
        if (googleBtn) googleBtn.disabled = false;
        return;
      }
      if (Array.isArray(body.shops) && body.shops.length > 1) {
        setBanner('ok', 'Signed in! Choose your shop below.');
        showShopPicker(body.shops);
        return;
      }
      if (body.portalUrl) {
        setBanner('ok', 'Signed in! Opening your billing dashboard…');
        location.href = body.portalUrl;
        return;
      }
      setBanner('warn', 'Could not locate a verified shop portal for this account.');
    } catch {
      setBanner('warn', 'Network error contacting LastCart. Please try again.');
    }
    if (emailBtn) emailBtn.disabled = false;
    if (googleBtn) googleBtn.disabled = false;
  });
}

if (googleBtn) {
  googleBtn.addEventListener('click', async () => {
    if (emailBtn) emailBtn.disabled = true;
    googleBtn.disabled = true;
    setBanner('info', 'Redirecting to Google Sign-In…');
    try {
      const res = await fetch('/api/auth/sign-in/social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'google',
          callbackURL: location.origin + '/billing/callback',
          disableRedirect: true,
        }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.url) {
        location.href = body.url;
        return;
      }
      setBanner('warn', body?.message || 'Google sign-in could not start. Try email sign-in or open LastCart.');
    } catch {
      setBanner('warn', 'Network error starting Google sign-in. Please retry.');
    }
    if (emailBtn) emailBtn.disabled = false;
    googleBtn.disabled = false;
  });
}
</script>
</html>`
}

export function renderBillingShopPickerPage({ ownerEmail = '', shops = [] }) {
  const shopCards = shops.length
    ? shops.map(shop => `
      <a class="btn btnLime" href="${esc(shop.portalUrl)}">
        ${esc(shop.name)}${shop.locality ? ` · ${esc(shop.locality)}` : ''}
      </a>`).join('')
    : '<p class="sub">No approved &amp; verified shop was found for this account yet. Submit your shop in the LastCart app first, then return here.</p>'

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<title>Select Shop — LastCart Billing</title>
<link rel="icon" type="image/png" href="${logoUrl}">
<style>${hubStyles}</style>
<div class="wrap">
  <header class="topbar">
    <div class="brand"><img src="${logoUrl}" alt="LastCart"><span class="brandTitle">LASTCART BILLING</span></div>
    <a class="btn btnSurface btnCompact" href="/billing">Switch Account</a>
  </header>
  <section class="hero">
    <span class="pill pillLimeSoft">${esc(ownerEmail || 'SIGNED IN')}</span>
    <h1>${shops.length ? 'Select a shop to manage billing' : 'No verified shop linked yet'}</h1>
    <div class="shopChoices">${shopCards}</div>
  </section>
</div></html>`
}

export function renderBillingAccountHubPage({
  portal, portalToken, razorpayKeyId = '', billingPlans,
}) {
  if (!portal) {
    return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Billing Link Not Found — LastCart</title>
<link rel="icon" type="image/png" href="${logoUrl}">
<style>${hubStyles}</style>
<div class="wrap">
  <header class="topbar">
    <div class="brand"><img src="${logoUrl}" alt="LastCart"><span class="brandTitle">LASTCART BILLING</span></div>
  </header>
  <section class="hero">
    <span class="pill pillCoral">SESSION NOT FOUND</span>
    <h1>This billing link is invalid or already removed</h1>
    <p class="sub">Open LastCart on your phone and tap <strong>Manage Plan on Web</strong> inside your Shopkeeper Billing tab to generate a fresh verified link for your account.</p>
    <div style="max-width:20rem"><a class="btn btnLime" href="lastcart://shopkeeper?tab=billing">Return to LastCart App</a></div>
  </section>
</div></html>`
  }

  const returnHref = esc(portal.returnUrl || 'lastcart://shopkeeper?tab=billing')
  const shopDisplay = `${esc(portal.shopName)}${portal.shopLocality ? ` · ${esc(portal.shopLocality)}` : ''}`
  const profileDisplay = esc(portal.ownerEmail || portal.ownerUserId)

  if (portal.expired) {
    return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Billing Session Expired — LastCart</title>
<link rel="icon" type="image/png" href="${logoUrl}">
<style>${hubStyles}</style>
<div class="wrap">
  <header class="topbar">
    <div class="brand"><img src="${logoUrl}" alt="LastCart"><span class="brandTitle">LASTCART BILLING</span></div>
    <a class="btn btnSurface btnCompact" href="${returnHref}">Return to App</a>
  </header>
  <section class="hero">
    <span class="pill pillCoral">LINK EXPIRED</span>
    <h1>Your web billing session timed out</h1>
    <p class="sub">For your security, web billing links for <strong>${shopDisplay}</strong> expire after 30 minutes. Open LastCart and tap <strong>Open Web Billing</strong> again for a fresh link.</p>
    <div style="max-width:20rem"><a class="btn btnLime" href="${returnHref}">Return to LastCart App</a></div>
  </section>
</div></html>`
  }

  const overview = portal.overview || {}
  const plans = overview.plans || billingPlans || {
    monthly: { pricePaise: 199900, days: 30 },
    yearly: { pricePaise: 1999900, days: 365 },
    item: { pricePaise: 4900, days: null },
  }
  const meta = resolvePortalPlanMeta(overview)
  const isYearly = meta.planKey === 'yearly'
  const isMonthly = meta.planKey === 'monthly'
  const mPrice = formatInr(plans.monthly.pricePaise)
  const yPrice = formatInr(plans.yearly.pricePaise)
  const iPrice = formatInr(plans.item.pricePaise)
  const autopayText = overview.autopay?.status
    ? String(overview.autopay.status).toUpperCase()
    : (overview.autopayAvailable
      ? 'Available'
      : (overview.directUpiAvailable ? `Direct UPI (${overview.directUpi?.vpa || 'Active'})` : 'On Hold (KYC pending)'))

  const pendingUpiHtml = (portal.upiRequests || []).length
    ? `<div style="margin-top:.65rem;display:grid;gap:.55rem">
        <div class="secTitle">Direct UPI Payment Submissions</div>
        ${(portal.upiRequests || []).map(row => {
          const pillCls = row.status === 'approved' ? 'pillLimeSoft' : (row.status === 'rejected' ? 'pillCoral' : 'pillPurple')
          const pillLabel = row.status === 'approved' ? 'VERIFIED & ACTIVE' : (row.status === 'rejected' ? 'REJECTED' : 'AWAITING VERIFICATION')
          return `<div class="histRow">
            <div class="histMain">
              <span class="histTitle">${esc(planTitle[row.plan] || row.plan)} · ${esc(formatInr(row.amountPaise))}</span>
              <span class="histMeta">UTR: ${esc(row.utr)} · Ref: ${esc(row.noteRef)} · Submitted ${esc(formatIst(row.submittedAt))}</span>
            </div>
            <div class="histActions">
              <span class="pill ${pillCls}">${pillLabel}</span>
            </div>
          </div>`
        }).join('')}
      </div>`
    : ''

  const historyHtml = (portal.history || []).length
    ? (portal.history || []).map(row => {
      const receiptUrl = `/billing/receipt?portal=${encodeURIComponent(portalToken)}&ref=${encodeURIComponent(row.reference)}`
      return `
      <div class="histRow">
        <div class="histMain">
          <span class="histTitle">${esc(planTitle[row.plan] || row.plan)}</span>
          <span class="histMeta">${esc(row.reference)} · Granted ${esc(formatIst(row.createdAt))}</span>
        </div>
        <div class="histActions">
          <span class="pill ${row.expiresAt && row.expiresAt > Date.now() ? 'pillLimeSoft' : 'pillPurple'}">
            ${row.expiresAt ? esc(`Until ${formatIst(row.expiresAt)}`) : 'Never expires'}
          </span>
          <a class="histBtn" href="${esc(receiptUrl)}">View Receipt</a>
          <a class="histBtn histBtnLime" href="${esc(receiptUrl + '&download=1')}">Download</a>
        </div>
      </div>`
    }).join('')
    : '<p class="sub">No paid passes or credits recorded yet for this shop. Your free trial slots appear above.</p>'

  const clientCfg = JSON.stringify({
    portalToken,
    razorpayKeyId,
    shopName: portal.shopName,
    ownerEmail: portal.ownerEmail || '',
    returnUrl: portal.returnUrl || 'lastcart://shopkeeper?tab=billing&billing=paid',
    checkoutAvailable: Boolean(overview.checkoutAvailable && razorpayKeyId),
    autopayAvailable: Boolean(overview.autopayAvailable),
    currentPlanLabel: meta.label,
    validUntilText: overview.activeUntil ? formatIst(overview.activeUntil) : '',
  }).replace(/</g, '\\u003c')

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<title>Account &amp; Billing — ${esc(portal.shopName)} · LastCart</title>
<link rel="icon" type="image/png" href="${logoUrl}">
<style>${hubStyles}</style>
<div class="wrap">
  <header class="topbar">
    <a class="brand" href="/"><img src="${logoUrl}" alt="LastCart"><span class="brandTitle">LASTCART BILLING</span></a>
    <div style="display:flex;gap:.5rem;flex-wrap:wrap;align-items:center">
      <a class="btn btnSurface btnCompact" href="/">Home</a>
      <a class="btn btnSurface btnCompact" href="/privacy">Privacy</a>
      <a id="returnTopBtn" class="btn btnLime btnCompact" href="${returnHref}">Return to LastCart App</a>
    </div>
  </header>

  <section class="hero ${isYearly ? 'heroYearly' : ''}">
    <span class="pill ${overview.pro ? 'pillLime' : 'pillPurple'}">${esc(meta.badge)}</span>
    <h1>${esc(meta.headline)}</h1>
    <p class="sub">${esc(meta.sub)}</p>
    <div class="metaGrid">
      <div class="metaCell"><span class="metaK">Verified Profile</span><span class="metaV">${profileDisplay}</span></div>
      <div class="metaCell"><span class="metaK">Shop</span><span class="metaV">${shopDisplay}</span></div>
      <div class="metaCell"><span class="metaK">Listing Credits</span><span class="metaV">${overview.pro ? 'Unlimited (Pro)' : `${overview.freeRemaining ?? 0} free · ${overview.credits ?? 0} paid`}</span></div>
      <div class="metaCell"><span class="metaK">UPI Autopay</span><span class="metaV">${esc(autopayText)}</span></div>
    </div>
  </section>

  <div id="hubStatus" class="banner" role="status" aria-live="polite"></div>

  <section id="directUpiPanel" class="upiPanel" hidden>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:.75rem;flex-wrap:wrap">
      <div style="display:grid;gap:.35rem">
        <span class="pill pillLime">PAY VIA DIRECT UPI</span>
        <h2 id="upiPlanTitle" style="margin:0;font-size:1.3rem">Selected Plan</h2>
      </div>
      <button id="closeUpiPanelBtn" type="button" class="btn btnSurface btnCompact">Change Plan</button>
    </div>
    <div class="upiGrid">
      <div class="qrBox"><img id="upiQrImg" width="200" height="200" alt="Scan UPI QR"></div>
      <div style="display:grid;gap:.6rem">
        <div class="copyRow"><span class="metaK">UPI ID</span><span id="upiVpaText" class="metaV"></span><button id="copyUpiVpaBtn" type="button" class="histBtn" style="border:0;cursor:pointer">Copy</button></div>
        <div id="upiNumRow" class="copyRow"><span class="metaK">UPI Number</span><span id="upiNumText" class="metaV"></span><button id="copyUpiNumBtn" type="button" class="histBtn" style="border:0;cursor:pointer">Copy</button></div>
        <div class="copyRow"><span class="metaK">Amount · Ref Note</span><span id="upiAmtNoteText" class="metaV"></span></div>
        <a id="upiAppOpenLink" class="btn btnLime" href="#">Open UPI App to Pay</a>
      </div>
    </div>
    <form id="hubUtrForm" class="utrForm">
      <input id="hubUtrInput" class="input" type="text" minlength="8" maxlength="40" placeholder="After paying, enter 12-digit UTR / UPI Ref ID" required>
      <button id="hubUtrSubmitBtn" type="submit" class="btn btnPurple" style="width:auto;min-width:210px">Submit UTR</button>
    </form>
    <p class="sub">Once you submit your UTR, an admin verifies your UPI credit and activates your plan automatically with an email + push alert.</p>
  </section>

  <div class="secHead">
    <h2 class="secTitle">Available Plans &amp; Upgrades</h2>
    <span class="pill pillPurple">0% ORDER COMMISSION</span>
  </div>

  <section class="plansGrid">
    <article class="planCard ${isYearly ? 'planCardActive' : ''}">
      <div class="planTop">
        <div class="planHead">
          <span class="planName">PRO ANNUAL PASS</span>
          <span class="pill ${isYearly ? 'pillLime' : 'pillPurple'}">${isYearly ? 'ACTIVE' : 'BEST VALUE'}</span>
        </div>
        <div class="price" style="color:${isYearly ? 'var(--lime)' : 'var(--purple)'}">${esc(yPrice)} <span class="priceSub">/ 365 days</span></div>
        <p class="sub">Unlimited daily surplus &amp; Surprise Bag listings for a full year. Save ₹3,989 compared to monthly.</p>
      </div>
      <button type="button" class="btn ${isYearly ? 'btnLime' : 'btnPurple'}" data-plan="yearly">
        ${isYearly ? 'Extend Annual (+365 days)' : 'Choose Pro Annual'}
      </button>
    </article>

    <article class="planCard ${isMonthly ? 'planCardActive' : ''}">
      <div class="planTop">
        <div class="planHead">
          <span class="planName">PRO MONTHLY PASS</span>
          ${isMonthly ? '<span class="pill pillLime">ACTIVE</span>' : ''}
        </div>
        <div class="price" style="color:var(--lime)">${esc(mPrice)} <span class="priceSub">/ 30 days</span></div>
        <p class="sub">Unlimited daily surplus &amp; Surprise Bag listings for 30 days. Ideal for active bakeries &amp; markets.</p>
      </div>
      <button type="button" class="btn ${isYearly ? 'btnSurface' : 'btnLime'}" data-plan="monthly">
        ${isMonthly ? 'Extend Monthly (+30 days)' : 'Choose Pro Monthly'}
      </button>
    </article>

    <article class="planCard">
      <div class="planTop">
        <div class="planHead">
          <span class="planName">PAY-PER-ITEM CREDIT</span>
          ${!overview.pro && (overview.credits ?? 0) > 0 ? '<span class="pill pillLimeSoft">IN USE</span>' : ''}
        </div>
        <div class="price" style="color:var(--lime)">${esc(iPrice)} <span class="priceSub">/ extra listing</span></div>
        <p class="sub">Add 1 non-expiring paid listing credit. Never expires until used on a valid food batch.</p>
      </div>
      <button type="button" class="btn btnSurface" data-plan="item">Buy 1 Listing Credit</button>
    </article>

    <article class="planCard">
      <div class="planTop">
        <div class="planHead">
          <span class="planName">STARTER TRIAL</span>
          <span class="pill ${!overview.pro && (overview.freeRemaining ?? 0) > 0 ? 'pillLime' : 'pillLimeSoft'}">${!overview.pro && (overview.freeRemaining ?? 0) > 0 ? 'ACTIVE' : 'INCLUDED'}</span>
        </div>
        <div class="price" style="color:var(--text)">₹0 <span class="priceSub">/ 3 listings</span></div>
        <p class="sub">Included automatically for every verified LastCart shop (${overview.freeRemaining ?? 0} of 3 remaining).</p>
      </div>
      <a class="btn btnSurface" href="${returnHref}">List Surplus in App</a>
    </article>
  </section>

  <section class="card">
    <h2 class="secTitle">Plan &amp; Entitlement History</h2>
    <div class="histList">${historyHtml}</div>
    ${pendingUpiHtml}
  </section>

  <p class="foot">Every upgrade made here unlocks immediately on <strong>${shopDisplay}</strong> (${profileDisplay}). Need help? Contact support from your LastCart Shop tab.</p>
</div>
${razorpayKeyId ? '<script src="https://checkout.razorpay.com/v1/checkout.js"></script>' : ''}
<script>
const hubCfg = ${clientCfg};
const statusBox = document.getElementById('hubStatus');
const planButtons = Array.from(document.querySelectorAll('button[data-plan]'));

function showStatus(kind, text) {
  statusBox.className = 'banner show ' + (kind === 'ok' ? 'bannerOk' : kind === 'warn' ? 'bannerWarn' : 'bannerInfo');
  statusBox.textContent = text;
}

function setBusy(busy) {
  planButtons.forEach(btn => { btn.disabled = busy; });
}

async function selectPlan(plan) {
  setBusy(true);
  showStatus('info', 'Preparing verified checkout session for ' + hubCfg.shopName + '…');
  try {
    const res = await fetch('/billing/portal/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ portalToken: hubCfg.portalToken, plan }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body) {
      showStatus('warn', body?.error === 'portal_session_expired'
        ? 'Your web billing session expired. Return to LastCart and tap Open Web Billing again.'
        : (body?.error || 'Could not prepare checkout session right now. Please try again.'));
      setBusy(false);
      return;
    }
    if (body.directUpiConfigured && body.directUpi) {
      openDirectUpiPanel(plan, body);
      setBusy(false);
      return;
    }
    if (!body.gatewayConfigured || !hubCfg.razorpayKeyId || (!body.gatewayOrderId && !body.gatewaySubscriptionId)) {
      showStatus('warn', 'Razorpay UPI Autopay checkout is currently on hold pending merchant KYC activation. No charge was made, and your current plan (' + hubCfg.currentPlanLabel + (hubCfg.validUntilText ? ' until ' + hubCfg.validUntilText : '') + ') remains unchanged.');
      setBusy(false);
      return;
    }
    if (!window.Razorpay) {
      showStatus('warn', 'Payment gateway script could not load. Check your connection and try again.');
      setBusy(false);
      return;
    }
    const rzp = new window.Razorpay({
      key: hubCfg.razorpayKeyId,
      ...(body.gatewaySubscriptionId
        ? { subscription_id: body.gatewaySubscriptionId }
        : { order_id: body.gatewayOrderId, amount: body.amountPaise, currency: 'INR' }),
      name: 'LastCart',
      description: String(plan).toUpperCase() + ' — ' + hubCfg.shopName,
      prefill: { email: hubCfg.ownerEmail },
      readonly: { email: true },
      theme: { color: '#c8e337' },
      modal: { ondismiss: () => setBusy(false) },
      handler: async response => {
        showStatus('info', 'Verifying payment signature and activating plan on ' + hubCfg.shopName + '…');
        const verRes = await fetch('/billing/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionToken: body.sessionToken,
            ...(response.razorpay_order_id ? { razorpay_order_id: response.razorpay_order_id } : {}),
            ...(response.razorpay_subscription_id ? { razorpay_subscription_id: response.razorpay_subscription_id } : {}),
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          }),
        });
        const verBody = await verRes.json().catch(() => null);
        if (!verRes.ok) {
          showStatus('warn', verBody?.error || 'Could not verify payment. Refresh or check LastCart.');
          setBusy(false);
          return;
        }
        showStatus('ok', 'Subscription confirmed and activated! Syncing back to LastCart…');
        setTimeout(() => { location.href = verBody?.returnUrl || hubCfg.returnUrl; }, 900);
      },
    });
    rzp.open();
  } catch {
    showStatus('warn', 'Network error contacting LastCart billing. Check your internet connection and retry.');
    setBusy(false);
  }
}

let activeUpiSessionToken = '';
const directUpiPanel = document.getElementById('directUpiPanel');
const upiPlanTitle = document.getElementById('upiPlanTitle');
const upiQrImg = document.getElementById('upiQrImg');
const upiVpaText = document.getElementById('upiVpaText');
const upiNumRow = document.getElementById('upiNumRow');
const upiNumText = document.getElementById('upiNumText');
const upiAmtNoteText = document.getElementById('upiAmtNoteText');
const upiAppOpenLink = document.getElementById('upiAppOpenLink');
const hubUtrForm = document.getElementById('hubUtrForm');
const hubUtrInput = document.getElementById('hubUtrInput');
const hubUtrSubmitBtn = document.getElementById('hubUtrSubmitBtn');

function openDirectUpiPanel(plan, body) {
  const upi = body.directUpi;
  activeUpiSessionToken = body.sessionToken || '';
  const planNames = { yearly: 'Pro Annual Pass (365 Days)', monthly: 'Pro Monthly Pass (30 Days)', item: 'Pay-Per-Item Credit' };
  const inr = '₹' + (Number(body.amountPaise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  upiPlanTitle.textContent = (planNames[plan] || plan) + ' · ' + inr;
  if (upi.qrSvg) upiQrImg.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(upi.qrSvg);
  upiVpaText.textContent = upi.vpa || '';
  if (upi.number) { upiNumRow.hidden = false; upiNumText.textContent = upi.number; } else { upiNumRow.hidden = true; }
  upiAmtNoteText.textContent = inr + ' · ' + (upi.noteRef || '');
  upiAppOpenLink.href = upi.upiUri || '#';
  hubUtrInput.value = '';
  hubUtrSubmitBtn.disabled = false;
  directUpiPanel.hidden = false;
  showStatus('info', 'Scan the QR or pay ' + inr + ' to ' + upi.vpa + ', then submit your UTR below.');
  directUpiPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function wireCopy(btnId, getText) {
  const b = document.getElementById(btnId);
  if (!b) return;
  b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(getText()); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1500); } catch {}
  });
}
wireCopy('copyUpiVpaBtn', () => upiVpaText.textContent || '');
wireCopy('copyUpiNumBtn', () => upiNumText.textContent || '');
document.getElementById('closeUpiPanelBtn')?.addEventListener('click', () => { directUpiPanel.hidden = true; });
hubUtrForm?.addEventListener('submit', async e => {
  e.preventDefault();
  const utr = String(hubUtrInput.value || '').trim();
  if (!activeUpiSessionToken || !utr) return;
  hubUtrSubmitBtn.disabled = true;
  showStatus('info', 'Submitting UTR ' + utr + ' for verification…');
  try {
    const res = await fetch('/billing/direct-upi/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionToken: activeUpiSessionToken, utr }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      hubUtrSubmitBtn.disabled = false;
      showStatus('warn', body?.error === 'utr_already_used'
        ? 'That UTR has already been submitted. Check your submissions below or enter a new UTR.'
        : (body?.error === 'invalid_utr' ? 'Please enter a valid 8–40 character UTR / UPI Reference ID.' : (body?.error || 'Could not submit UTR. Please retry.')));
      return;
    }
    directUpiPanel.hidden = true;
    showStatus('ok', 'UTR ' + (body?.utr || utr) + ' submitted! Reloading verification status…');
    setTimeout(() => { location.reload(); }, 900);
  } catch {
    hubUtrSubmitBtn.disabled = false;
    showStatus('warn', 'Network error submitting UTR. Please retry.');
  }
});

planButtons.forEach(btn => {
  btn.addEventListener('click', () => selectPlan(btn.getAttribute('data-plan')));
});
</script>
</html>`
}

export function renderBillingReceiptPage({ portal = null, receipt = null, portalToken = '' }) {
  if (!portal || !receipt) {
    return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<title>Receipt Unavailable — LastCart</title>
<link rel="icon" type="image/png" href="${logoUrl}">
<style>${hubStyles}</style>
<div class="wrap">
  <header class="topbar">
    <div class="brand"><img src="${logoUrl}" alt="LastCart"><span class="brandTitle">LASTCART RECEIPT</span></div>
    <a class="btn btnSurface btnCompact" href="/billing">Web Billing</a>
  </header>
  <section class="hero">
    <span class="pill pillCoral">RECEIPT UNAVAILABLE</span>
    <h1>This receipt link is invalid or expired</h1>
    <p class="sub">Return to your LastCart billing dashboard or open Web Billing to view updated receipts.</p>
    <div style="max-width:20rem"><a class="btn btnLime" href="/billing">Open Web Billing</a></div>
  </section>
</div></html>`
  }

  const shopDisplay = `${esc(portal.shopName)}${portal.shopLocality ? ` · ${esc(portal.shopLocality)}` : ''}`
  const accountDisplay = esc(portal.ownerEmail || portal.ownerUserId)
  const backHubUrl = esc(`/billing?portal=${encodeURIComponent(portalToken)}`)
  const downloadUrl = esc(`/billing/receipt?portal=${encodeURIComponent(portalToken)}&ref=${encodeURIComponent(receipt.reference)}&download=1`)
  const issuedIst = formatIst(receipt.createdAt)
  const validUntilIst = receipt.expiresAt ? formatIst(receipt.expiresAt) : 'Never expires (1 paid listing credit)'
  const amountDisplay = receipt.amountPaise > 0 ? formatInr(receipt.amountPaise) : 'Complimentary / Grant (₹0)'

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<title>Receipt ${esc(receipt.reference)} — LastCart</title>
<style>${hubStyles}
.rGrid{display:grid;gap:.6rem;background:var(--surface);border-radius:16px;padding:1.1rem}
.rRow{display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap;font-size:.93rem}
.rK{color:var(--muted)}.rV{font-weight:700;text-align:right;word-break:break-word}
@media print{
  body{background:#fff;color:#111}
  .card,.hero,.rGrid{background:#fff!important;color:#111!important;box-shadow:none}
  .rK{color:#444!important}.pill{background:#eee!important;color:#111!important}
  .noPrint{display:none!important}
}
</style>
<div class="wrap">
  <header class="topbar noPrint">
    <div class="brand"><span class="brandTitle">LASTCART BILLING RECEIPT</span></div>
    <a class="btn btnSurface btnCompact" href="${backHubUrl}">Back to Billing Hub</a>
  </header>

  <section class="hero">
    <span class="pill ${receipt.active ? 'pillLime' : 'pillPurple'}">${receipt.active ? 'ACTIVE ENTITLEMENT · PAID' : 'HISTORICAL ENTITLEMENT'}</span>
    <h1>${esc(receipt.planLabel)}</h1>
    <p class="sub">Official LastCart shopkeeper billing summary for <strong>${shopDisplay}</strong>.</p>

    <div class="rGrid">
      <div class="rRow"><span class="rK">Receipt Reference</span><span class="rV">${esc(receipt.reference)}</span></div>
      ${receipt.paymentId ? `<div class="rRow"><span class="rK">${receipt.kindLabel === 'Direct UPI Transfer' ? 'UPI Ref / UTR' : 'Razorpay Payment ID'}</span><span class="rV">${esc(receipt.paymentId)}</span></div>` : ''}
      <div class="rRow"><span class="rK">Account Profile</span><span class="rV">${accountDisplay}</span></div>
      <div class="rRow"><span class="rK">Shop</span><span class="rV">${shopDisplay}</span></div>
      <div class="rRow"><span class="rK">Shop ID</span><span class="rV">${esc(portal.shopId)}</span></div>
      <div class="rRow"><span class="rK">Plan</span><span class="rV">${esc(receipt.planLabel)}</span></div>
      <div class="rRow"><span class="rK">Billing Method</span><span class="rV">${esc(receipt.kindLabel)}</span></div>
      <div class="rRow"><span class="rK">Amount</span><span class="rV">${esc(amountDisplay)}</span></div>
      <div class="rRow"><span class="rK">Issued On</span><span class="rV">${esc(issuedIst)}</span></div>
      <div class="rRow"><span class="rK">Valid Until</span><span class="rV">${esc(validUntilIst)}</span></div>
    </div>

    <div class="authActions noPrint">
      <button id="printBtn" type="button" class="btn btnLime" style="flex:1;min-width:190px">Print / Save PDF</button>
      <a class="btn btnPurple" style="flex:1;min-width:190px" href="${downloadUrl}">Download Receipt (.html)</a>
    </div>
  </section>
  <p class="foot">Shoppers always pay at your counter (0% LastCart commission). Keep this receipt for your store records.</p>
</div>
<script>
const pBtn = document.getElementById('printBtn');
if (pBtn) pBtn.addEventListener('click', () => window.print());
</script>
</html>`
}
