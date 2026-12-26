import { TERMS_VERSION } from '@lastcart/shared'

export const termsVersion = TERMS_VERSION

export const homePage = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>LastCart — Hyper-Local Surplus Deals</title>
<style>
:root{color-scheme:dark;--bg:#080908;--panel:#141711;--surface:#1b1f16;--text:#f2f1e8;--muted:#aaae9f;--lime:#c8e337;--purple:#bcabff}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:48rem;margin:0 auto;padding:2.25rem 1.25rem 3.5rem;display:grid;gap:1.15rem}
.hero{background:linear-gradient(145deg,#181d12 0%,#141711 60%,#1c172b 100%);border-radius:22px;padding:1.5rem;display:grid;gap:.85rem}
.pill{display:inline-block;padding:.32rem .78rem;border-radius:999px;background:rgba(188,171,255,.16);color:var(--purple);font-size:.76rem;font-weight:800;letter-spacing:.06em;width:fit-content}
h1{margin:0;font-size:2rem;line-height:1.12;color:var(--text)}
p{margin:0;color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:.85rem}
.card{background:var(--panel);border-radius:18px;padding:1.2rem;display:grid;gap:.6rem;text-decoration:none;color:var(--text)}
.card h2{margin:0;font-size:1.08rem;color:var(--lime)}
.cta{display:inline-block;width:fit-content;padding:.82rem 1.2rem;border-radius:12px;background:var(--lime);color:#080908;font-weight:800;text-decoration:none}
.links{display:flex;gap:.75rem;flex-wrap:wrap}
.sec{display:inline-block;padding:.82rem 1.1rem;border-radius:12px;background:var(--surface);color:var(--text);font-weight:700;text-decoration:none}
</style>
<main>
  <section class="hero">
    <span class="pill">LASTCART WEB HUB</span>
    <h1>Rescue daily local surplus. 0% store commission.</h1>
    <p>LastCart connects nearby shoppers with verified neighborhood bakeries, grocers, and kitchens offering fresh discounts before closing time.</p>
    <div class="links">
      <a class="cta" href="/billing">Shopkeeper Web Billing</a>
      <a class="sec" href="/privacy">Privacy Policy</a>
      <a class="sec" href="/terms">Terms</a>
    </div>
  </section>
  <section class="grid">
    <a class="card" href="/billing"><h2>Manage Shop Plans</h2><p>Sign in with your LastCart shopkeeper email or Google account to view plans, extend Pro passes, or check billing history.</p></a>
    <a class="card" href="/privacy#delete-account"><h2>Privacy &amp; Data Deletion</h2><p>Review what data LastCart collects, how safety checks work, and how to delete your account at any time.</p></a>
    <a class="card" href="/terms"><h2>Marketplace Rules</h2><p>Read guidelines for shoppers and shopkeepers, lawful food requirements, and zero-commission store pickups.</p></a>
  </section>
</main></html>`

const legalStyle = `
:root{color-scheme:dark;--bg:#080908;--panel:#141711;--surface:#1b1f16;--text:#f2f1e8;--muted:#aaae9f;--lime:#c8e337;--purple:#bcabff}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:46rem;margin:0 auto;padding:2rem 1.25rem 3.5rem;display:grid;gap:1.1rem}
.nav{display:flex;gap:.75rem;flex-wrap:wrap;margin-bottom:.25rem}
.pill{display:inline-block;padding:.35rem .8rem;border-radius:999px;background:var(--surface);color:var(--text);text-decoration:none;font-size:.82rem;font-weight:700}
.pillActive{background:var(--lime);color:#080908}
.card{background:var(--panel);border-radius:18px;padding:1.25rem;display:grid;gap:.55rem}
h1,h2{line-height:1.2;margin:0}
h1{font-size:1.85rem;color:var(--lime)}
h2{font-size:1.12rem;color:var(--text)}
p,li{margin:0;color:var(--muted)}
ul{margin:.2rem 0 0;padding-left:1.2rem;display:grid;gap:.45rem}
a{color:var(--lime)}
`

export const termsPage = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>LastCart Terms &amp; Marketplace Rules</title>
<style>${legalStyle}</style>
<main>
  <nav class="nav">
    <a class="pill pillActive" href="/terms">Terms of Service</a>
    <a class="pill" href="/privacy">Privacy Policy &amp; Account Deletion</a>
  </nav>
  <h1>LastCart Marketplace Terms</h1>
  <p>Version ${termsVersion}</p>
  <section class="card"><h2>Shoppers</h2><p>LastCart helps you discover offers from independent shops. The shop sells the goods and handles payment, collection and purchase concerns. Check availability, pricing, ingredients, allergens, storage and dates with the shop before buying. Report suspicious or unsafe listings using the report action in the app.</p></section>
  <section class="card"><h2>Shopkeepers</h2><p>List only lawful food suitable for sale. You are responsible for accurate descriptions, stock, pricing, allergens, safe handling, dates and any licences or permissions required by law. Weapons, ammunition, explosives, hazardous chemicals, controlled substances and other dangerous items are prohibited. Do not disguise prohibited goods as food. LastCart may reject or remove listings or restrict shop access.</p></section>
  <section class="card"><h2>Listing plans</h2><p>Each verified shop receives three free listing slots. Listings undergo automated safety review before appearing to shoppers. When paid shopkeeper plans or credits are active via LastCart web billing, they unlock additional listings cleanly on your verified shop account.</p></section>
  <section class="card"><h2>Responsibility and your rights</h2><p>To the extent permitted by law, LastCart and its developers are not liable for losses caused by independent sellers’ products, inaccurate seller claims or transactions completed with sellers. Nothing here limits rights, duties or liability that applicable law does not allow the parties to limit. See our <a href="/privacy">Privacy Policy</a> for data practices.</p></section>
</main></html>`

export const privacyPage = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>LastCart Privacy Policy</title>
<style>${legalStyle}</style>
<main>
  <nav class="nav">
    <a class="pill" href="/terms">Terms of Service</a>
    <a class="pill pillActive" href="/privacy">Privacy Policy</a>
  </nav>
  <h1>LastCart Privacy Policy</h1>
  <p>Last updated: December 27, 2026 · App Package: <code>com.lastcart.mobile</code></p>

  <section class="card">
    <h2>1. Data We Collect</h2>
    <ul>
      <li><strong>Account &amp; Profile:</strong> Email address, display name, mobile phone number, and role preference (Shopper or Shopkeeper).</li>
      <li><strong>Shopkeeper Store Data:</strong> Shop name, typed street/city/PIN address, shop timings, optional map coordinates, food listings, pricing, and listing photos.</li>
      <li><strong>Approximate / Precise Location (When In Use only):</strong> Used only while the app is open to find nearby deals, calculate shop distances, or pin a shop on Deal Radar. LastCart never tracks background location.</li>
      <li><strong>Camera, Photos &amp; Microphone (Optional):</strong> Camera is used only when scanning pickup QR codes; Photo Library is used to attach surplus item photos or save promotional Story posters; Microphone is used only when holding/tapping Voice-to-List to transcribe product fields.</li>
      <li><strong>App Activity &amp; Device Tokens:</strong> Saved deals, followed shops, pickup reservations, craving alerts, and Expo push notification tokens (if enabled).</li>
    </ul>
  </section>

  <section class="card">
    <h2>2. How Data Is Used</h2>
    <ul>
      <li>Deliver location-relevant surplus food listings and calculate pickup windows &amp; shop open/closed status.</li>
      <li>Generate and verify single-use 6-character / QR pickup codes between shoppers and shopkeepers.</li>
      <li>Run automated safety moderation on uploaded product descriptions and photos to block prohibited items.</li>
      <li>Send opt-in alerts (followed shop drops, Happy Hour price drops, matching Craving Alerts, and 10-minute pickup reminders).</li>
    </ul>
  </section>

  <section class="card">
    <h2>3. Service Providers &amp; Third-Party Processors</h2>
    <p>LastCart never sells your personal data. Data is processed only by core infrastructure providers required to operate the service: <strong>Google Firebase Authentication</strong> (email &amp; Google sign-in), <strong>Cloudflare Workers, D1 &amp; Workers AI</strong> (hosting, encrypted storage, voice parsing, and image safety checks), <strong>Expo Push Notifications</strong> (push delivery), and <strong>Razorpay</strong> (only when a shopkeeper completes web billing).</p>
  </section>

  <section class="card" id="delete-account">
    <h2>4. Account &amp; Data Deletion</h2>
    <p>You can permanently delete your LastCart account and associated personal data at any time:</p>
    <ul>
      <li><strong>Shoppers:</strong> Open <strong>Profile &rarr; Account &amp; Security &rarr; Delete account</strong>, confirm your password and type <code>DELETE</code>.</li>
      <li><strong>Shopkeepers:</strong> Open the <strong>Shop</strong> tab &rarr; <strong>Account &amp; Security &rarr; Delete account</strong>, confirm your password and type <code>DELETE</code>.</li>
    </ul>
    <p>Deletion immediately removes your session credentials, push tokens, saved alerts, and contact records, cancels active uncollected pickup reservations, and revokes merchant access. If you cannot access the app, email <a href="mailto:arush.kshatriya@gmail.com">arush.kshatriya@gmail.com</a> from your registered email address for manual deletion within 7 days.</p>
  </section>

  <section class="card">
    <h2>5. Security &amp; Contact</h2>
    <p>All app-to-server traffic uses HTTPS/TLS in release builds, and session tokens are stored securely on-device via Expo SecureStore. Privacy questions: <a href="mailto:arush.kshatriya@gmail.com">arush.kshatriya@gmail.com</a>.</p>
  </section>
</main></html>`
