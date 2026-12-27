import { TERMS_VERSION } from '@lastcart/shared'
import { logoUrl } from './brand.js'

export const termsVersion = TERMS_VERSION

export const homePage = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>LastCart — Fresh Surplus Food Deals · Zero Commission</title>
<meta name="description" content="LastCart connects local shoppers with verified neighborhood bakeries, grocers, and kitchens offering fresh daily surplus food at 15% to 70% off with 0% order commission.">
<link rel="icon" type="image/png" href="${logoUrl}">
<style>
:root{color-scheme:dark;--bg:#090b08;--panel:#141711;--surface:#1b1f16;--surface2:#24291d;--text:#f2f1e8;--muted:#aaae9f;--lime:#c8e337;--limeDark:#080908;--limeSoft:rgba(200,227,55,.14);--purple:#bcabff;--purpleSoft:rgba(188,171,255,.16);--coral:#ff825b;--coralSoft:rgba(255,130,91,.16)}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;-webkit-font-smoothing:antialiased;overflow-x:hidden}
a{color:inherit;text-decoration:none}
button{font:inherit;cursor:pointer;border:0}
.scrollTrack{position:fixed;top:0;left:0;right:0;height:3px;z-index:80;background:rgba(255,255,255,.06);pointer-events:none}
.scrollFill{height:100%;width:100%;transform-origin:left center;transform:scaleX(0);background:linear-gradient(90deg,var(--lime),var(--purple),var(--coral))}
.glowOrb{position:fixed;border-radius:999px;filter:blur(90px);pointer-events:none;z-index:-1;opacity:.22;transition:transform .25s ease-out}
.orb1{width:34rem;height:34rem;background:var(--lime);top:-12rem;left:-10rem}
.orb2{width:30rem;height:30rem;background:var(--purple);top:18rem;right:-10rem;opacity:.2}
.orb3{width:28rem;height:28rem;background:var(--coral);bottom:-10rem;left:22%;opacity:.16}

.navWrap{position:sticky;top:0;z-index:60;background:rgba(9,11,8,.8);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)}
.navInner{max-width:72rem;margin:0 auto;padding:.85rem 1.25rem;display:flex;align-items:center;justify-content:space-between;gap:1rem}
.brand{display:inline-flex;align-items:center;gap:.65rem}
.brand img{width:36px;height:36px;border-radius:10px}
.brandWord{font-size:1.3rem;font-weight:900;letter-spacing:-.02em;font-style:italic;color:var(--lime)}
.menuLinks{display:flex;align-items:center;gap:.35rem;flex-wrap:wrap}
.navItem{padding:.48rem .85rem;border-radius:999px;font-size:.86rem;font-weight:700;color:var(--muted);transition:background .18s ease,color .18s ease,transform .18s ease}
.navItem:hover{background:var(--surface);color:var(--text);transform:translateY(-1px)}
.navActions{display:flex;align-items:center;gap:.55rem}
.ctaBtn{display:inline-flex;align-items:center;justify-content:center;gap:.45rem;padding:.72rem 1.15rem;border-radius:13px;font-weight:800;font-size:.88rem;letter-spacing:.01em;transition:transform .16s ease,opacity .16s ease}
.ctaBtn:hover{transform:translateY(-1px)}
.ctaBtn:active{transform:scale(.97)}
.ctaLime{background:var(--lime);color:var(--limeDark)}
.ctaPurple{background:var(--purpleSoft);color:var(--purple)}
.ctaSurface{background:var(--surface2);color:var(--text)}
.menuToggle{display:none;background:var(--surface);color:var(--text);padding:.55rem .85rem;border-radius:11px;font-weight:800;font-size:.85rem}
.mobileDrawer{display:none;max-width:72rem;margin:0 auto;padding:0 1.25rem 1rem;gap:.45rem}
.mobileDrawer.open{display:grid}
.mobileDrawer a{padding:.75rem 1rem;border-radius:12px;background:var(--panel);font-weight:700;color:var(--text)}
.mobileDrawer a.mobileCta{background:var(--lime);color:var(--limeDark);text-align:center}

main{max-width:72rem;margin:0 auto;padding:1.25rem 1.25rem 4.5rem;display:grid;gap:3.5rem}
.hero{display:grid;grid-template-columns:1.15fr .85fr;gap:2rem;align-items:center;padding:1.8rem 0 .75rem}
.pill{display:inline-flex;align-items:center;gap:.4rem;padding:.35rem .82rem;border-radius:999px;font-size:.75rem;font-weight:800;letter-spacing:.07em;text-transform:uppercase;width:fit-content}
.pillLime{background:var(--limeSoft);color:var(--lime)}
.pillSolidLime{background:var(--lime);color:var(--limeDark)}
.pillPurple{background:var(--purpleSoft);color:var(--purple)}
.pillCoral{background:var(--coralSoft);color:var(--coral)}
.heroTitle{margin:.85rem 0 0;font-size:clamp(2.2rem,5.2vw,3.9rem);line-height:1.02;letter-spacing:-.035em;font-weight:900}
.heroTitle span{color:var(--lime)}
.heroCopy{margin:1rem 0 0;font-size:1.06rem;color:var(--muted);max-width:36rem}
.heroBtns{display:flex;gap:.75rem;flex-wrap:wrap;margin-top:1.4rem}
.statsRow{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.75rem;margin-top:1.6rem}
.statTile{background:var(--panel);border-radius:16px;padding:.95rem;display:grid;gap:.2rem}
.statVal{font-size:1.45rem;font-weight:900;line-height:1.1;color:var(--lime)}
.statVal.purple{color:var(--purple)}.statVal.coral{color:var(--coral)}
.statLbl{font-size:.75rem;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}

.stage{position:relative;display:grid;gap:.85rem;perspective:900px}
.dealFloat{background:var(--panel);border-radius:22px;padding:1.15rem;display:grid;gap:.65rem;box-shadow:0 22px 45px rgba(0,0,0,.45);will-change:transform;transition:transform .28s cubic-bezier(.22,.61,.36,1)}
.dealFloatTop{display:flex;justify-content:space-between;align-items:center;gap:.5rem}
.dealName{font-size:1.15rem;font-weight:900;margin:0}
.dealShop{font-size:.82rem;color:var(--muted)}
.dealPriceRow{display:flex;align-items:baseline;justify-content:space-between;gap:.75rem}
.dealPrice{font-size:1.65rem;font-weight:900;color:var(--lime)}
.dealMrp{font-size:.88rem;color:var(--muted);text-decoration:line-through;margin-left:.45rem}
.dealBanner{background:linear-gradient(135deg,#1f260c 0%,#141711 55%,#221c3a 100%);border-radius:22px;padding:1.15rem;display:flex;align-items:center;justify-content:space-between;gap:.85rem}
.qrBox{background:#f2f1e8;color:#080908;border-radius:12px;padding:.55rem .75rem;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-weight:900;font-size:.95rem;letter-spacing:.08em}

.section{display:grid;gap:1.3rem}
.secHead{display:grid;gap:.45rem;max-width:44rem}
.secTitle{margin:0;font-size:clamp(1.6rem,3.4vw,2.45rem);line-height:1.1;letter-spacing:-.025em;font-weight:900}
.secCopy{margin:0;color:var(--muted);font-size:.98rem}

.stepsGrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem}
.stepCard{background:var(--panel);border-radius:22px;padding:1.35rem;display:grid;gap:.7rem;align-content:start}
.stepNum{width:38px;height:38px;border-radius:12px;display:inline-flex;align-items:center;justify-content:center;font-weight:900;font-size:.95rem}
.stepCard h3{margin:0;font-size:1.15rem;font-weight:800}
.stepCard p{margin:0;color:var(--muted);font-size:.92rem}

.roleTabs{display:inline-flex;gap:.45rem;background:var(--panel);padding:.4rem;border-radius:14px;width:fit-content}
.roleTab{padding:.6rem 1rem;border-radius:10px;background:transparent;color:var(--muted);font-weight:800;font-size:.86rem;transition:background .18s ease,color .18s ease}
.roleTab.activeLime{background:var(--lime);color:var(--limeDark)}
.roleTab.activePurple{background:var(--purple);color:#120d22}
.featureGrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem}
.featureGrid[hidden]{display:none}
.featCard{background:var(--panel);border-radius:20px;padding:1.25rem;display:grid;gap:.55rem;align-content:start}
.featCard h3{margin:0;font-size:1.05rem;font-weight:800}
.featCard p{margin:0;color:var(--muted);font-size:.9rem}

.billingHero{background:linear-gradient(145deg,#1b220d 0%,#141711 58%,#221b3a 100%);border-radius:26px;padding:1.85rem;display:grid;grid-template-columns:1.2fr .8fr;gap:1.5rem;align-items:center}
.menuCardGrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.85rem}
.navCard{background:var(--surface);border-radius:18px;padding:1.1rem;display:grid;gap:.4rem;transition:transform .16s ease,background .16s ease}
.navCard:hover{transform:translateY(-2px);background:var(--surface2)}
.navCard h3{margin:0;font-size:1rem;color:var(--lime)}
.navCard.purple h3{color:var(--purple)}.navCard.coral h3{color:var(--coral)}
.navCard p{margin:0;font-size:.85rem;color:var(--muted)}

.reveal{opacity:0;transform:translateY(28px) scale(.97);transition:opacity .7s cubic-bezier(.22,.61,.36,1),transform .7s cubic-bezier(.22,.61,.36,1)}
.reveal.revealLeft{transform:translateX(-28px)}
.reveal.revealRight{transform:translateX(28px)}
.reveal.in{opacity:1;transform:translate3d(0,0,0) scale(1)}

.footer{max-width:72rem;margin:0 auto;padding:1.5rem 1.25rem 3rem;display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;color:var(--muted);font-size:.86rem}
.footerLinks{display:flex;gap:1rem;flex-wrap:wrap}
.footerLinks a:hover{color:var(--lime)}

@media (max-width:900px){
  .hero,.billingHero{grid-template-columns:1fr}
  .stepsGrid,.featureGrid,.menuCardGrid{grid-template-columns:1fr}
  .statsRow{grid-template-columns:repeat(2,minmax(0,1fr))}
  .menuLinks{display:none}
  .menuToggle{display:inline-flex}
}
@media (prefers-reduced-motion:reduce){
  html{scroll-behavior:auto}
  .reveal,.dealFloat,.glowOrb{transition:none;transform:none;opacity:1}
}
</style>
<div class="scrollTrack"><div id="scrollFill" class="scrollFill"></div></div>
<div id="orb1" class="glowOrb orb1"></div>
<div id="orb2" class="glowOrb orb2"></div>
<div id="orb3" class="glowOrb orb3"></div>

<header class="navWrap">
  <div class="navInner">
    <a class="brand" href="/"><img src="${logoUrl}" alt="LastCart"><span class="brandWord">LASTCART</span></a>
    <nav class="menuLinks" aria-label="Main navigation">
      <a class="navItem" href="#how-it-works">How It Works</a>
      <a class="navItem" href="#features">Features</a>
      <a class="navItem" href="#safety">Safety</a>
      <a class="navItem" href="/billing">Web Billing</a>
      <a class="navItem" href="/privacy">Privacy Policy</a>
      <a class="navItem" href="/terms">Terms</a>
    </nav>
    <div class="navActions">
      <a class="ctaBtn ctaLime" href="/billing">Billing Portal</a>
      <button id="menuToggle" type="button" class="menuToggle" aria-expanded="false" aria-controls="mobileDrawer">Menu</button>
    </div>
  </div>
  <nav id="mobileDrawer" class="mobileDrawer" aria-label="Mobile menu">
    <a href="#how-it-works">How It Works</a>
    <a href="#features">Shopper &amp; Shopkeeper Features</a>
    <a href="#safety">AI Safety &amp; Trust</a>
    <a href="/privacy">Privacy Policy &amp; Account Deletion</a>
    <a href="/terms">Marketplace Terms</a>
    <a class="mobileCta" href="/billing">Open Web Billing Portal</a>
  </nav>
</header>

<main>
  <section class="hero">
    <div class="reveal in">
      <span class="pill pillLime">0% ORDER COMMISSION · HYPER-LOCAL FOOD RESCUE</span>
      <h1 class="heroTitle">Rescue fresh daily surplus at <span>last-hour prices</span>.</h1>
      <p class="heroCopy">LastCart connects nearby shoppers with verified neighborhood bakeries, produce stalls, dairies, and kitchens. Shops turn unsold end-of-day stock into instant footfall; shoppers save 15% to 70%+ and pay directly at pickup.</p>
      <div class="heroBtns">
        <a class="ctaBtn ctaLime" href="/billing">Shopkeeper Web Billing</a>
        <a class="ctaBtn ctaPurple" href="#how-it-works">See How LastCart Works</a>
        <a class="ctaBtn ctaSurface" href="lastcart://">Open Mobile App</a>
      </div>
      <div class="statsRow">
        <div class="statTile"><span class="statVal">0%</span><span class="statLbl">Store Commission</span></div>
        <div class="statTile"><span class="statVal purple">15–70%</span><span class="statLbl">Daily Savings</span></div>
        <div class="statTile"><span class="statVal coral">15 sec</span><span class="statLbl">Voice-to-List</span></div>
        <div class="statTile"><span class="statVal">QR</span><span class="statLbl">Instant Counter Verify</span></div>
      </div>
    </div>

    <div id="heroStage" class="stage reveal revealRight in">
      <article class="dealFloat" data-parallax="0.06">
        <div class="dealFloatTop">
          <span class="pill pillSolidLime">-55% OFF · HAPPY HOUR DROP</span>
          <span class="pill pillCoral">EXPIRES IN 45M</span>
        </div>
        <h2 class="dealName">Artisan Sourdough Loaf · Veg</h2>
        <span class="dealShop">The Bakehouse · 0.4 km away · Pay Cash / UPI at counter</span>
        <div class="dealPriceRow">
          <div><span class="dealPrice">₹54</span><span class="dealMrp">₹120</span></div>
          <span class="pill pillPurple">4 LEFT</span>
        </div>
      </article>

      <article class="dealFloat" data-parallax="-0.04">
        <div class="dealFloatTop">
          <span class="pill pillPurple">SURPRISE BAG · CURATED</span>
          <span class="pill pillLime">VEGAN / EGGLESS</span>
        </div>
        <h2 class="dealName">Evening Bakery Surprise Bag (4 Items)</h2>
        <span class="dealShop">Croissants, multigrain buns &amp; muffins before closing</span>
        <div class="dealPriceRow">
          <div><span class="dealPrice">₹99</span><span class="dealMrp">₹240</span></div>
          <span class="pill pillLime">15%+ FLOOR GUARANTEED</span>
        </div>
      </article>

      <div class="dealBanner" data-parallax="0.03">
        <div>
          <span class="pill pillLime">SINGLE-USE PICKUP PASS</span>
          <p class="dealShop" style="margin:.45rem 0 0;color:var(--text)">Show QR or 6-char code at the counter — stock updates live.</p>
        </div>
        <div class="qrBox">A7K9M2</div>
      </div>
    </div>
  </section>

  <section id="how-it-works" class="section">
    <div class="secHead reveal">
      <span class="pill pillPurple">WHAT LASTCART DOES</span>
      <h2 class="secTitle">Three steps from surplus shelf to happy customer</h2>
      <p class="secCopy">Built for speed on real neighborhood shops — no slow onboarding, no delivery middleman markups, and zero commission on pickups.</p>
    </div>
    <div class="stepsGrid">
      <article class="stepCard reveal" style="transition-delay:.05s">
        <span class="stepNum pillSolidLime">01</span>
        <h3>List in 15 seconds (EN / HI / MR)</h3>
        <p>Shopkeepers speak or type items — e.g. <em>“10 pav bhaji buns expiring tomorrow, MRP 80, sell 45”</em> — or pack a Surprise Bag. Automated AI safety checks review listings instantly.</p>
      </article>
      <article class="stepCard reveal" style="transition-delay:.14s">
        <span class="stepNum" style="background:var(--purple);color:#120d22">02</span>
        <h3>Shoppers discover &amp; lock deals</h3>
        <p>Browse by Deal Radar map, Veg/Vegan/Eggless/Jain filters, Happy Hour price drops, or Smart Craving Alerts — then reserve a pickup hold without paying app markups.</p>
      </article>
      <article class="stepCard reveal" style="transition-delay:.23s">
        <span class="stepNum" style="background:var(--coral);color:#180904">03</span>
        <h3>Pay the shop, scan QR, zero cut</h3>
        <p>Customer visits the shop, pays Cash or Shop UPI directly at the counter, and the shopkeeper scans the QR or 6-char code to redeem and decrement stock automatically.</p>
      </article>
    </div>
  </section>

  <section id="features" class="section">
    <div class="secHead reveal">
      <span class="pill pillLime">BUILT FOR BOTH SIDES OF THE COUNTER</span>
      <h2 class="secTitle">Explore shopper &amp; shopkeeper capabilities</h2>
      <div class="roleTabs" role="tablist" aria-label="Choose role features">
        <button id="tabShoppers" type="button" class="roleTab activeLime" role="tab" aria-selected="true">For Shoppers</button>
        <button id="tabShopkeepers" type="button" class="roleTab" role="tab" aria-selected="false">For Shopkeepers</button>
      </div>
    </div>

    <div id="panelShoppers" class="featureGrid">
      <article class="featCard reveal"><span class="pill pillLime">DEAL RADAR</span><h3>Nearby Shops &amp; Live Map</h3><p>Pinpoint open neighborhood stores within 1–25 km, check live closing countdowns, and navigate straight to pickup.</p></article>
      <article class="featCard reveal"><span class="pill pillPurple">CRAVING ALERTS</span><h3>Notify Me If It Drops</h3><p>Set alerts like <em>“Paneer or Sourdough within 5 km at 40%+ off”</em> and receive real-time pushes the moment stock lands.</p></article>
      <article class="featCard reveal"><span class="pill pillCoral">SMART FILTERS</span><h3>Dietary &amp; Similarity Match</h3><p>Filter cleanly by Veg, Non-Veg, Vegan, Eggless, or Jain, and discover similar nearby items automatically.</p></article>
    </div>

    <div id="panelShopkeepers" class="featureGrid" hidden>
      <article class="featCard reveal"><span class="pill pillPurple">VOICE-TO-LIST</span><h3>Speak in Hindi, Marathi, or English</h3><p>Hold the mic to auto-fill product name, stock, MRP, discounted price, and expiry dates for products or Surprise Bags.</p></article>
      <article class="featCard reveal"><span class="pill pillLime">HAPPY HOUR &amp; FLYERS</span><h3>Auto Last-Hour Drops &amp; Posters</h3><p>Schedule an automatic pre-closing discount boost and generate 9:16 WhatsApp / Instagram Story flyers with one tap.</p></article>
      <article class="featCard reveal"><span class="pill pillCoral">LIVE STOCK &amp; QR</span><h3>Fast Counter Handover</h3><p>Inspect reserved items before confirming, scan back-to-back QR pickups, or bulk clear expiring items at closing.</p></article>
    </div>
  </section>

  <section id="safety" class="section">
    <div class="secHead reveal">
      <span class="pill pillCoral">SAFETY, PRIVACY &amp; WEB ACCOUNT HUB</span>
      <h2 class="secTitle">Fast AI moderation &amp; transparent billing</h2>
    </div>
    <div class="billingHero reveal">
      <div>
        <span class="pill pillPurple">WEB BILLING &amp; RECEIPTS</span>
        <h3 style="margin:.75rem 0 .45rem;font-size:1.55rem">Manage shop plans, receipts, and account policies</h3>
        <p class="secCopy">Every verified shop gets 3 complimentary listing credits. Upgrade to Pro Monthly, Pro Annual, or single non-expiring credits on the web portal, view/print itemized receipts, and sync instantly back to your app.</p>
        <div class="heroBtns" style="margin-top:1.15rem">
          <a class="ctaBtn ctaLime" href="/billing">Open Web Billing Portal</a>
          <a class="ctaBtn ctaSurface" href="/privacy#delete-account">Account Deletion Info</a>
        </div>
      </div>
      <div class="menuCardGrid" style="grid-template-columns:1fr">
        <a class="navCard" href="/billing"><h3>Web Billing &amp; Receipts &rarr;</h3><p>Sign in with Email or Google to view active passes, switch plans, or download receipts.</p></a>
        <a class="navCard purple" href="/privacy"><h3>Privacy Policy &amp; Data Safety &rarr;</h3><p>See exactly how location, camera, mic, and account deletion work on iOS &amp; Android.</p></a>
        <a class="navCard coral" href="/terms"><h3>Marketplace Terms &amp; Rules &rarr;</h3><p>Automated food-safety checks, prohibited items policy, and 0% pickup commission terms.</p></a>
      </div>
    </div>
  </section>
</main>

<footer class="footer">
  <span>&copy; 2026 LastCart · Hyper-Local Surplus Marketplace</span>
  <div class="footerLinks">
    <a href="/billing">Web Billing</a>
    <a href="/privacy">Privacy Policy</a>
    <a href="/privacy#delete-account">Delete Account</a>
    <a href="/terms">Terms of Service</a>
  </div>
</footer>

<script>
const scrollFill = document.getElementById('scrollFill');
const orb1 = document.getElementById('orb1');
const orb2 = document.getElementById('orb2');
const orb3 = document.getElementById('orb3');
const parallaxCards = Array.from(document.querySelectorAll('[data-parallax]'));
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const menuToggle = document.getElementById('menuToggle');
const mobileDrawer = document.getElementById('mobileDrawer');
if (menuToggle && mobileDrawer) {
  menuToggle.addEventListener('click', () => {
    const open = mobileDrawer.classList.toggle('open');
    menuToggle.setAttribute('aria-expanded', String(open));
  });
  mobileDrawer.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
    mobileDrawer.classList.remove('open');
    menuToggle.setAttribute('aria-expanded', 'false');
  }));
}

const tabShoppers = document.getElementById('tabShoppers');
const tabShopkeepers = document.getElementById('tabShopkeepers');
const panelShoppers = document.getElementById('panelShoppers');
const panelShopkeepers = document.getElementById('panelShopkeepers');
function switchRole(role) {
  const isShopper = role === 'shoppers';
  tabShoppers.className = 'roleTab' + (isShopper ? ' activeLime' : '');
  tabShopkeepers.className = 'roleTab' + (!isShopper ? ' activePurple' : '');
  tabShoppers.setAttribute('aria-selected', String(isShopper));
  tabShopkeepers.setAttribute('aria-selected', String(!isShopper));
  panelShoppers.hidden = !isShopper;
  panelShopkeepers.hidden = isShopper;
  (isShopper ? panelShoppers : panelShopkeepers).querySelectorAll('.reveal').forEach(el => el.classList.add('in'));
}
if (tabShoppers && tabShopkeepers) {
  tabShoppers.addEventListener('click', () => switchRole('shoppers'));
  tabShopkeepers.addEventListener('click', () => switchRole('shopkeepers'));
}

const revealEls = Array.from(document.querySelectorAll('.reveal'));
if (reduced || !('IntersectionObserver' in window)) {
  revealEls.forEach(el => el.classList.add('in'));
} else {
  const io = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -32px 0px' });
  revealEls.forEach(el => io.observe(el));
}

let ticking = false;
function onScrollFrame() {
  ticking = false;
  const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const y = window.scrollY || 0;
  const progress = Math.min(1, Math.max(0, y / maxScroll));
  if (scrollFill) scrollFill.style.transform = 'scaleX(' + progress.toFixed(4) + ')';
  if (reduced) return;
  if (orb1) orb1.style.transform = 'translate3d(' + (progress * 45).toFixed(1) + 'px,' + (y * 0.14).toFixed(1) + 'px,0)';
  if (orb2) orb2.style.transform = 'translate3d(' + (-progress * 40).toFixed(1) + 'px,' + (-y * 0.09).toFixed(1) + 'px,0)';
  if (orb3) orb3.style.transform = 'translate3d(0,' + (-y * 0.12).toFixed(1) + 'px,0)';
  parallaxCards.forEach(card => {
    const rate = parseFloat(card.getAttribute('data-parallax') || '0');
    const shift = Math.max(-24, Math.min(24, y * rate));
    card.style.transform = 'translate3d(0,' + shift.toFixed(1) + 'px,0)';
  });
}
window.addEventListener('scroll', () => {
  if (!ticking) {
    ticking = true;
    requestAnimationFrame(onScrollFrame);
  }
}, { passive: true });
onScrollFrame();
</script>
</html>`

const legalStyle = `
:root{color-scheme:dark;--bg:#080908;--panel:#141711;--surface:#1b1f16;--text:#f2f1e8;--muted:#aaae9f;--lime:#c8e337;--purple:#bcabff}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:46rem;margin:0 auto;padding:2rem 1.25rem 3.5rem;display:grid;gap:1.1rem}
.nav{display:flex;gap:.6rem;flex-wrap:wrap;margin-bottom:.25rem}
.pill{display:inline-block;padding:.4rem .85rem;border-radius:999px;background:var(--surface);color:var(--text);text-decoration:none;font-size:.82rem;font-weight:700}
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
    <a class="pill" href="/">Home</a>
    <a class="pill" href="/billing">Web Billing</a>
    <a class="pill pillActive" href="/terms">Terms of Service</a>
    <a class="pill" href="/privacy">Privacy Policy</a>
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
    <a class="pill" href="/">Home</a>
    <a class="pill" href="/billing">Web Billing</a>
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
