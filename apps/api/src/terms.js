import { TERMS_VERSION } from '@lastcart/shared'
import { logoUrl } from './brand.js'

export const termsVersion = TERMS_VERSION

function escHtml(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** @param {{ origin?: string, path?: string, title: string, description: string, verificationToken?: string, jsonLd?: Record<string, any> | null }} opts */
function seoHeadTags({ origin = 'https://lastcart.pages.dev', path = '/', title, description, verificationToken = '', jsonLd = null }) {
  const base = String(origin || 'https://lastcart.pages.dev').replace(/\/$/, '')
  const canonical = `${base}${path.startsWith('/') ? path : `/${path}`}`
  const token = String(verificationToken || '').trim()
  return `
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">
<link rel="canonical" href="${escHtml(canonical)}">
${token ? `<meta name="google-site-verification" content="${escHtml(token)}">` : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="LastCart">
<meta property="og:title" content="${escHtml(title)}">
<meta property="og:description" content="${escHtml(description)}">
<meta property="og:url" content="${escHtml(canonical)}">
<meta property="og:image" content="${escHtml(base)}/og-banner.png">
<meta property="og:image:secure_url" content="${escHtml(base)}/og-banner.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="LastCart logo and hyper-local surplus food marketplace banner">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escHtml(title)}">
<meta name="twitter:description" content="${escHtml(description)}">
<meta name="twitter:image" content="${escHtml(base)}/og-banner.png">
<meta name="twitter:image:alt" content="LastCart logo and hyper-local surplus food marketplace banner">
<link rel="icon" type="image/png" href="${escHtml(base)}/brand-icon.png">
<link rel="shortcut icon" type="image/png" href="${escHtml(base)}/brand-icon.png">
<link rel="apple-touch-icon" href="${escHtml(base)}/brand-icon.png">
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>` : ''}`
}

/** @param {{ origin?: string, env?: Record<string, any> }} [opts] */
export function renderHomePage({ origin = 'https://lastcart.pages.dev', env = {} } = {}) {
  const base = String(origin || 'https://lastcart.pages.dev').replace(/\/$/, '')
  const latestVersion = String(env.LATEST_APP_VERSION || '1.0.1').trim() || '1.0.1'
  const title = 'LastCart — Hyper-Local Surplus Food Marketplace'
  const description = 'LastCart connects nearby shoppers with verified neighborhood bakeries, produce shops, dairies, and kitchens offering fresh daily surplus food at 15%+ off MRP with 0% commission.'
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${base}/#organization`,
        name: 'LastCart',
        url: `${base}/`,
        logo: `${base}/brand-icon.png`,
        description,
      },
      {
        '@type': 'WebSite',
        '@id': `${base}/#website`,
        url: `${base}/`,
        name: 'LastCart',
        alternateName: ['LastCart App', 'LastCart Surplus Food'],
        publisher: { '@id': `${base}/#organization` },
      },
      {
        '@type': 'MobileApplication',
        name: 'LastCart',
        operatingSystem: 'Android, iOS',
        applicationCategory: 'ShoppingApplication',
        url: `${base}/download`,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
      },
    ],
  }
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
${seoHeadTags({ origin: base, path: '/', title, description, verificationToken: env.GOOGLE_SITE_VERIFICATION, jsonLd })}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;600;700&family=Space+Grotesk:wght@400;500;700&family=Syne:wght@700;800&display=swap">
<style>
:root{
  color-scheme:dark;
  --black:#070807;
  --surface:#10120f;
  --surface2:#191c17;
  --ivory:#f3efe6;
  --muted:#a6aa9b;
  --neon:#c8ff00;
  --lilac:#b9a7ff;
  --coral:#ff6b57;
  --font-display:'Syne',system-ui,-apple-system,sans-serif;
  --font-serif:'Instrument Serif',Georgia,serif;
  --font-sans:'Space Grotesk',system-ui,-apple-system,sans-serif;
  --font-mono:'JetBrains Mono',ui-monospace,SFMono-Regular,Consolas,monospace;
}
*{box-sizing:border-box;border-radius:0}
html{scroll-behavior:smooth;background:var(--black);width:100%;max-width:100%;overflow-x:hidden;overflow-x:clip}
body{
  margin:0;
  width:100%;
  max-width:100%;
  background:var(--black);
  color:var(--ivory);
  font:400 16px/1.55 var(--font-sans);
  -webkit-font-smoothing:antialiased;
  overflow-x:hidden;
  overflow-x:clip;
}
main,section,article,aside,.wrap,.hero,.heroLower,.factsAsym,.flowRow,.roleLayout,.bentoAsym,.portalGrid,.footerTop,.stepPanel,.stepAside,.bTile{min-width:0;max-width:100%}
a{color:inherit;text-decoration:none}
button{font:inherit;cursor:pointer;border:0;background:none;color:inherit}

/* Segmented 3-color scroll progress bar — strictly zero gradients */
.scrollBar{position:fixed;top:0;left:0;right:0;height:4px;z-index:90;display:grid;grid-template-columns:repeat(3,1fr);background:#141612;pointer-events:none}
.scrollSeg{height:100%;transform-origin:left center;transform:scaleX(0)}
.scrollSeg.s1{background:var(--neon)}.scrollSeg.s2{background:var(--lilac)}.scrollSeg.s3{background:var(--coral)}

/* Abstract Solid Neon, Lilac & Coral Geometric Backdrop (zero gradients, zero blur) */
.geoStage{position:fixed;inset:0;z-index:0;pointer-events:none;overflow:hidden;background:var(--black)}
.geoStage svg{position:absolute;will-change:transform}
.geoTopRight{top:-6vh;right:-8vw;width:62vw;max-width:860px;height:auto}
.geoMidLeft{top:34vh;left:-10vw;width:44vw;max-width:620px;height:auto}
.geoBottomRight{bottom:-12vh;right:-6vw;width:54vw;max-width:740px;height:auto}

.pageLayer{position:relative;z-index:2;width:100%;max-width:100%;overflow-x:clip}

/* Header Navigation — Asymmetric architectural strip with underline wipe & zero pills */
.navBar{position:sticky;top:0;z-index:70;background:var(--black)}
.navInner{
  max-width:92rem;margin:0 auto;padding:1rem clamp(1.25rem,4vw,3.5rem);
  display:flex;align-items:center;justify-content:space-between;gap:1.5rem;
}
.brand{display:inline-flex;align-items:center;gap:.8rem}
.brand img{width:40px;height:40px;display:block;background:transparent;padding:0;object-fit:contain}
.brandText{font-family:var(--font-display);font-weight:800;font-size:1.35rem;letter-spacing:-.04em;text-transform:uppercase;color:var(--ivory)}
.brandTag{font-family:var(--font-mono);font-size:.66rem;font-weight:700;letter-spacing:.18em;color:var(--neon);text-transform:uppercase}

.navMenu{display:flex;align-items:center;gap:clamp(1rem,2vw,2.2rem)}
.navLink{
  position:relative;display:inline-flex;align-items:center;gap:.45rem;padding:.35rem 0;
  font-family:var(--font-mono);font-size:.73rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--ivory);
}
.navLink span.idx{color:var(--lilac)}
.navLink::after{
  content:"";position:absolute;left:0;bottom:0;height:2px;width:0;
  background:var(--neon);transition:width .24s cubic-bezier(.22,.61,.36,1);
}
.navLink:hover::after{width:100%}
.navLink:hover{color:var(--neon)}

.navRight{display:flex;align-items:center;gap:.75rem;flex-shrink:0}
.navInstall{padding:.75rem 1.2rem;font-size:.76rem;letter-spacing:.14em;box-shadow:4px 4px 0 var(--coral)}
.navInstall:hover{box-shadow:7px 7px 0 var(--lilac)}
.menuBtn{
  display:none;padding:.75rem 1rem;background:var(--lilac);color:var(--black);
  font-family:var(--font-mono);font-size:.74rem;font-weight:700;letter-spacing:.15em;text-transform:uppercase;
}
.drawer{display:none;background:var(--surface);padding:1rem clamp(1.25rem,4vw,3.5rem) 1.5rem}
.drawer.open{display:grid;gap:.5rem}
.drawer a{padding:.85rem 1rem;background:var(--black);font-family:var(--font-mono);font-size:.82rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--ivory)}
.drawer a.drawerLime{background:var(--neon);color:var(--black)}

/* Rectangular Architectural Buttons — ZERO pills, offset block hover */
.btn{
  position:relative;display:inline-flex;align-items:center;justify-content:space-between;gap:1.1rem;
  padding:1.05rem 1.45rem;
  font-family:var(--font-mono);font-size:.8rem;font-weight:700;letter-spacing:.15em;text-transform:uppercase;
  transition:transform .18s cubic-bezier(.22,.61,.36,1),background .18s ease,color .18s ease;
}
.btn:hover{transform:translate(-4px,-4px)}
.btn:active{transform:translate(0,0)}
.btnHeroInstall{
  width:100%;padding:1.35rem 1.65rem;font-size:.96rem;letter-spacing:.14em;
  background:var(--neon);color:var(--black);box-shadow:8px 8px 0 var(--coral);
}
.btnHeroInstall:hover{box-shadow:12px 12px 0 var(--lilac)}
.heroBtnMeta{display:block;font-size:.66rem;letter-spacing:.15em;opacity:.78;margin-top:.22rem}
.btnNeon{background:var(--neon);color:var(--black);box-shadow:6px 6px 0 var(--lilac)}
.btnNeon:hover{box-shadow:10px 10px 0 var(--coral)}
.btnLilac{background:var(--lilac);color:var(--black);box-shadow:6px 6px 0 var(--coral)}
.btnLilac:hover{box-shadow:10px 10px 0 var(--neon)}
.btnCoral{background:var(--coral);color:var(--black);box-shadow:6px 6px 0 var(--neon)}
.btnDark{background:var(--surface2);color:var(--ivory);box-shadow:6px 6px 0 var(--neon)}
.btnSmall{padding:.75rem 1.1rem;font-size:.73rem;box-shadow:4px 4px 0 var(--coral)}
.btnSmall:hover{box-shadow:7px 7px 0 var(--lilac)}

/* Container & Asymmetric Hero */
.wrap{max-width:92rem;margin:0 auto;padding:0 clamp(1.25rem,4vw,3.5rem)}
.hero{padding-block:clamp(1.6rem,3.6vw,3.2rem) clamp(2.8rem,5vw,4.6rem);display:grid;gap:clamp(1.5rem,3vw,2.6rem)}
.heroMeta{
  display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:1rem;
}
.monoStamp{
  display:inline-flex;align-items:center;gap:.65rem;padding:.45rem .85rem;
  background:var(--lilac);color:var(--black);
  font-family:var(--font-mono);font-size:.72rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase;
}
.monoStamp.coral{background:var(--coral);color:var(--black)}
.monoStamp.neon{background:var(--neon);color:var(--black)}
.monoNote{font-family:var(--font-mono);font-size:.72rem;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)}

.heroDisplay{margin:0;display:grid;gap:.06em}
.displayLine{
  display:block;
  font-family:var(--font-display);font-weight:800;
  font-size:clamp(2.15rem,6.8vw,6.8rem);
  line-height:.9;letter-spacing:-.045em;text-transform:uppercase;
  white-space:nowrap;
  will-change:transform;
}
.displayLine.indent{padding-left:clamp(0rem,5.5vw,5.5rem);color:var(--lilac)}
.displayLine.rightPush{padding-left:clamp(0rem,12vw,13rem);color:var(--neon)}
.serifMix{
  font-family:var(--font-serif);font-style:italic;font-weight:400;
  text-transform:lowercase;letter-spacing:-.02em;color:var(--coral);
  font-size:1.12em;padding-right:.06em;
}

.heroLower{
  display:grid;grid-template-columns:6fr 6fr;gap:clamp(1.5rem,3vw,2.5rem);align-items:stretch;
}
.heroCopyBlock{
  background:var(--surface);padding:clamp(1.5rem,2.6vw,2.25rem);
  display:grid;gap:1.25rem;align-content:space-between;
  box-shadow:8px 8px 0 var(--coral);
}
.heroLead{margin:0;font-size:clamp(1.02rem,1.35vw,1.18rem);line-height:1.55;color:var(--ivory)}
.heroActions{display:grid;gap:.9rem}
.heroSubActions{display:grid;grid-template-columns:1fr 1fr;gap:.85rem}

.factsAsym{
  display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:1rem;align-items:stretch;
}
.factBlock{padding:1.35rem;display:grid;gap:.5rem;align-content:space-between}
.factA{grid-column:span 7;background:var(--neon);color:var(--black)}
.factB{grid-column:span 5;background:var(--lilac);color:var(--black)}
.factC{grid-column:span 5;background:var(--coral);color:var(--black)}
.factD{grid-column:span 7;background:var(--surface2);color:var(--ivory)}
.factNum{font-family:var(--font-display);font-weight:800;font-size:clamp(2.1rem,3.6vw,3.3rem);line-height:.92;letter-spacing:-.04em}
.factLbl{font-family:var(--font-mono);font-size:.72rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase}
.factSub{font-size:.88rem;line-height:1.4;opacity:.92}

/* Kinetic Solid Ticker Strip clipped cleanly inside viewport */
.tickerWrap{width:100%;max-width:100%;overflow:hidden;padding:1.25rem 0;margin:1rem 0 2rem}
.tickerBand{
  background:var(--neon);color:var(--black);overflow:hidden;
  padding:1rem 0;transform:rotate(-1.2deg) scale(1.02);
}
.tickerTrack{display:flex;gap:2.5rem;width:max-content;animation:marquee 24s linear infinite}
.tickerItem{
  font-family:var(--font-mono);font-size:.86rem;font-weight:700;letter-spacing:.18em;text-transform:uppercase;white-space:nowrap;
  display:inline-flex;align-items:center;gap:2.5rem;
}
.tickerMark{display:inline-block;width:12px;height:12px;background:var(--coral)}
@keyframes marquee{0%{transform:translateX(0)}100%{transform:translateX(-50%)}}

/* Section Headers — Editorial Asymmetric */
.sec{padding-block:clamp(3rem,5.5vw,5.2rem);display:grid;gap:clamp(2rem,3.8vw,3rem)}
.secHeader{display:grid;grid-template-columns:7.5fr 4.5fr;gap:2rem;align-items:end}
.secIndex{font-family:var(--font-mono);font-size:.78rem;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:var(--lilac);display:block;margin-bottom:.75rem}
.secTitle{
  margin:0;font-family:var(--font-display);font-weight:800;
  font-size:clamp(2.25rem,4.9vw,4.75rem);line-height:.92;letter-spacing:-.04em;text-transform:uppercase;
}
.secTitle em{font-family:var(--font-serif);font-style:italic;font-weight:400;text-transform:lowercase;color:var(--neon)}
.secLead{margin:0;font-size:1.02rem;color:var(--muted);max-width:30rem;justify-self:end;text-align:right}

/* Asymmetric 12-Col Staggered Process Rows (NO symmetric 3-cards) */
.flowStack{display:grid;gap:clamp(2.2rem,4vw,3rem)}
.flowRow{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:1.1rem;align-items:stretch}
.stepBigNum{
  font-family:var(--font-display);font-weight:800;font-size:clamp(3.6rem,7vw,6.8rem);
  line-height:.84;letter-spacing:-.05em;padding:1.25rem;
  display:flex;flex-direction:column;justify-content:space-between;align-items:flex-start;gap:.5rem;
}
.stepSubTag{
  font-family:var(--font-mono);font-size:.68rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase;opacity:.78;
}
.stepPanel{padding:clamp(1.5rem,3vw,2.5rem);display:grid;grid-template-columns:minmax(0,1fr);gap:1rem;align-content:space-between}
.stepPanel h3{margin:0;font-family:var(--font-display);font-weight:800;font-size:clamp(1.45rem,2.5vw,2.2rem);line-height:1.04;letter-spacing:-.03em;text-transform:uppercase;overflow-wrap:break-word}
.stepPanel p{margin:0;font-size:1rem;line-height:1.58}
.stepAside{padding:1.5rem;display:grid;gap:.75rem;align-content:space-between;font-family:var(--font-mono);font-size:.78rem;letter-spacing:.1em;text-transform:uppercase}

.r1Num{grid-column:span 2;background:var(--neon);color:var(--black)}
.r1Main{grid-column:span 6;background:var(--surface);color:var(--ivory)}
.r1Aside{grid-column:span 4;background:var(--lilac);color:var(--black)}

.r2Aside{grid-column:span 4;background:var(--coral);color:var(--black)}
.r2Main{grid-column:span 6;background:var(--surface2);color:var(--ivory)}
.r2Num{grid-column:span 2;background:var(--lilac);color:var(--black)}

.r3Num{grid-column:span 3;background:var(--coral);color:var(--black)}
.r3Main{grid-column:span 5;background:var(--neon);color:var(--black)}
.r3Aside{grid-column:span 4;background:var(--surface);color:var(--ivory);box-shadow:8px 8px 0 var(--lilac)}

/* Interactive Role Section — Left Sticky Display + Right Staggered Blocks */
.roleLayout{display:grid;grid-template-columns:5fr 7fr;gap:clamp(1.8rem,4vw,4rem);align-items:start}
.roleSticky{position:sticky;top:6rem;display:grid;gap:1.4rem}
.roleSticky .secTitle{font-size:clamp(2.1rem,3.9vw,3.75rem)}
.tabBar{display:grid;grid-template-columns:1fr 1fr;gap:.75rem}
.tabBtn{
  padding:1.05rem 1.2rem;text-align:left;background:var(--surface);color:var(--ivory);
  font-family:var(--font-mono);font-size:.78rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;
  transition:background .18s ease,color .18s ease,transform .18s ease;
}
.tabBtn:hover{transform:translate(-3px,-3px)}
.tabBtn.activeNeon{background:var(--neon);color:var(--black);box-shadow:5px 5px 0 var(--coral)}
.tabBtn.activeLilac{background:var(--lilac);color:var(--black);box-shadow:5px 5px 0 var(--neon)}

.bentoAsym{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:1rem;padding-bottom:16px}
.bentoAsym[hidden]{display:none}
.bTile{padding:clamp(1.35rem,2.2vw,2rem);display:grid;grid-template-columns:minmax(0,1fr);gap:.85rem;align-content:space-between;overflow:hidden}
.bTile h3{margin:0;font-family:var(--font-display);font-weight:800;font-size:clamp(1.1rem,1.48vw,1.52rem);line-height:1.06;letter-spacing:-.025em;text-transform:uppercase;overflow-wrap:break-word}
.bTile p{margin:0;font-size:.96rem;line-height:1.52}
.bTag{font-family:var(--font-mono);font-size:.7rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase}
.bSpan7{grid-column:span 7}.bSpan5{grid-column:span 5}
.bObsidian{background:var(--surface);color:var(--ivory)}
.bLilac{background:var(--lilac);color:var(--black)}
.bCoral{background:var(--coral);color:var(--black)}
.bNeon{background:var(--neon);color:var(--black)}
.bOffsetDown{transform:translateY(14px)}

/* Asymmetric Mobile App Installer Matrix */
.installGrid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:1.25rem;align-items:stretch}
.installCard{padding:clamp(1.6rem,3vw,2.6rem);display:grid;gap:1.25rem;align-content:space-between}
.installAndroid{grid-column:span 7;background:var(--surface);color:var(--ivory);box-shadow:8px 8px 0 var(--neon)}
.installIos{grid-column:span 5;background:var(--coral);color:var(--black);box-shadow:8px 8px 0 var(--lilac)}
.installCard h3{margin:0;font-family:var(--font-display);font-weight:800;font-size:clamp(1.8rem,3.5vw,2.85rem);line-height:.95;letter-spacing:-.035em;text-transform:uppercase}
.installBtnHero{padding:1.25rem 1.55rem;font-size:.88rem;width:100%}
.mobileInstallDock{display:none}
.installCard p{margin:0;font-size:.98rem;line-height:1.55}
.installMeta{font-family:var(--font-mono);font-size:.72rem;font-weight:700;letter-spacing:.15em;text-transform:uppercase;opacity:.88}

/* Full-Bleed Solid Lilac & Coral Web Portal + Safety Band */
.portalSection{background:var(--lilac);color:var(--black);padding:clamp(3.2rem,6vw,5.5rem) 0;margin-top:2rem}
.portalGrid{display:grid;grid-template-columns:7fr 5fr;gap:clamp(1.5rem,4vw,3.5rem);align-items:start}
.portalTitle{
  margin:0;font-family:var(--font-display);font-weight:800;
  font-size:clamp(2.5rem,6.5vw,5.6rem);line-height:.9;letter-spacing:-.045em;text-transform:uppercase;
}
.portalCopy{margin:1.25rem 0 0;font-size:1.05rem;max-width:34rem;line-height:1.58}
.portalLinks{display:grid;gap:1rem}
.portalCard{
  display:grid;gap:.45rem;padding:1.45rem;background:var(--black);color:var(--ivory);
  transition:transform .18s cubic-bezier(.22,.61,.36,1),box-shadow .18s ease;
  box-shadow:6px 6px 0 var(--coral);
}
.portalCard:hover{transform:translate(-4px,-4px);box-shadow:10px 10px 0 var(--neon)}
.portalCard h3{margin:0;font-family:var(--font-display);font-weight:800;font-size:1.28rem;letter-spacing:-.02em;text-transform:uppercase;color:var(--neon)}
.portalCard.coralCard h3{color:var(--coral)}
.portalCard.ivoryCard h3{color:var(--lilac)}
.portalCard p{margin:0;font-size:.9rem;color:var(--muted)}

/* Monumental Footer */
.footer{background:var(--black);padding:clamp(3rem,5vw,4.5rem) 0 2.5rem}
.footerTop{display:grid;grid-template-columns:7fr 5fr;gap:2rem;align-items:end;padding-bottom:2.5rem}
.footerCol{display:grid;gap:.55rem;justify-self:end;text-align:right}
.footerCol a{font-family:var(--font-mono);font-size:.8rem;font-weight:700;letter-spacing:.15em;text-transform:uppercase;color:var(--ivory)}
.footerCol a:hover{color:var(--neon)}
.megaWord{
  margin:0;font-family:var(--font-display);font-weight:800;
  font-size:clamp(2rem,9.6vw,10.4rem);line-height:.88;letter-spacing:-.04em;
  text-transform:uppercase;color:var(--coral);user-select:none;max-width:100%;overflow:hidden;
}
.megaWord span{color:var(--neon)}
.footerNote{margin-top:1.25rem;font-family:var(--font-mono);font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}

/* Scroll Reveal */
.reveal{opacity:0;transform:translateY(38px);transition:opacity .7s cubic-bezier(.22,.61,.36,1),transform .7s cubic-bezier(.22,.61,.36,1)}
.reveal.in{opacity:1;transform:translate3d(0,0,0)}

@media (max-width:960px){
  .navMenu{display:none}
  .menuBtn{display:inline-flex}
  .heroLower,.secHeader,.roleLayout,.portalGrid,.footerTop{grid-template-columns:1fr}
  .secLead,.footerCol{justify-self:start;text-align:left}
  .roleSticky{position:static}
  .flowStack{gap:2.85rem}
  .flowRow{gap:.45rem}
  .stepBigNum{flex-direction:row;align-items:center;justify-content:space-between}
  .r2Num{order:-2}.r2Main{order:-1}.r2Aside{order:1}
  .factA,.factB,.factC,.factD,.r1Num,.r1Main,.r1Aside,.r2Aside,.r2Main,.r2Num,.r3Num,.r3Main,.r3Aside,.bSpan7,.bSpan5,.installAndroid,.installIos{grid-column:span 12;transform:none}
  .displayLine{font-size:clamp(1.9rem,8.8vw,4.5rem);line-height:.94;white-space:normal}
  .displayLine.indent,.displayLine.rightPush{padding-left:0}
  .factB,.factC,.bOffsetDown{transform:none}
  .heroSubActions{grid-template-columns:1fr 1fr}
}
@media (max-width:640px){
  .navInner,.wrap,.drawer{padding-left:1rem;padding-right:1rem}
  .navInner{gap:.5rem;padding-top:.75rem;padding-bottom:.75rem}
  .navRight{gap:.45rem}
  .navInstall{padding:.56rem .68rem;font-size:.63rem;letter-spacing:.07em;box-shadow:3px 3px 0 var(--coral);gap:.35rem;white-space:nowrap}
  .navInstall .deskOnly{display:none}
  .menuBtn{padding:.56rem .68rem;font-size:.63rem;letter-spacing:.07em}
  .brand{gap:.42rem;min-width:0}
  .brand img{width:28px;height:28px;flex-shrink:0}
  .brandText{font-size:.86rem;letter-spacing:-.03em}
  .brandTag{display:none}
  .hero{padding-top:1.25rem;gap:1.35rem}
  .displayLine{font-size:clamp(1.75rem,8.1vw,2.65rem);line-height:.95}
  .secTitle,.portalTitle,.roleSticky .secTitle{font-size:clamp(1.75rem,7.8vw,2.75rem);line-height:.96}
  .stepPanel h3,.bTile h3,.installCard h3{font-size:clamp(1.18rem,5.1vw,1.5rem);line-height:1.08;letter-spacing:-.02em}
  .stepBigNum{font-size:clamp(2.8rem,12vw,4rem);padding:1rem}
  .heroCopyBlock{box-shadow:5px 5px 0 var(--coral)}
  .heroActions,.heroSubActions{display:grid;grid-template-columns:1fr;gap:.85rem}
  .heroActions .btn{width:100%;box-shadow:4px 4px 0 var(--lilac)}
  .heroActions .btnHeroInstall{box-shadow:6px 6px 0 var(--coral);padding:1.15rem 1.25rem;font-size:.86rem}
  .heroActions .btnLilac{box-shadow:4px 4px 0 var(--coral)}
  .heroActions .btnCoral{box-shadow:4px 4px 0 var(--neon)}
  .btn:hover{transform:none}
  .portalCard{box-shadow:4px 4px 0 var(--coral)}
  .installAndroid{box-shadow:5px 5px 0 var(--neon)}
  .installIos{box-shadow:5px 5px 0 var(--lilac)}
  .r3Aside{box-shadow:5px 5px 0 var(--lilac)}
  .tabBtn{padding:.85rem .75rem;font-size:.7rem;letter-spacing:.1em}
  .megaWord{font-size:clamp(1.8rem,9.1vw,3.1rem);line-height:.92}
  .footer{padding-bottom:8.5rem}
  .mobileInstallDock{
    position:fixed;left:0;right:0;bottom:0;z-index:80;
    background:var(--black);border-top:2px solid var(--neon);
    padding:.55rem 1rem;display:flex;align-items:center;justify-content:space-between;gap:.65rem;
  }
  .mobileInstallDock .dockMeta{display:grid;gap:.08rem}
  .mobileInstallDock .dockTitle{font-family:var(--font-display);font-weight:800;font-size:.88rem;letter-spacing:-.02em;color:var(--ivory)}
  .mobileInstallDock .dockSub{font-family:var(--font-mono);font-size:.58rem;letter-spacing:.1em;text-transform:uppercase;color:var(--neon)}
  .mobileInstallDock .dockBtn{padding:.65rem .9rem;font-size:.68rem;box-shadow:3px 3px 0 var(--coral);white-space:nowrap}
}
@media (prefers-reduced-motion:reduce){
  html{scroll-behavior:auto}
  .tickerTrack{animation:none}
  .reveal,.geoStage svg,.displayLine{transition:none;transform:none;opacity:1}
}
</style>

<div class="scrollBar"><div id="s1" class="scrollSeg s1"></div><div id="s2" class="scrollSeg s2"></div><div id="s3" class="scrollSeg s3"></div></div>

<!-- Abstract Solid Neon, Lilac & Coral SVG Backdrop -->
<div class="geoStage" aria-hidden="true">
  <svg id="geo1" class="geoTopRight" data-speed="0.16" viewBox="0 0 800 600" fill="none">
    <polygon points="440,0 800,0 800,320 560,260" fill="#b9a7ff" fill-opacity="0.22"/>
    <polygon points="560,180 800,240 800,520 470,410" fill="#ff6b57" fill-opacity="0.18"/>
    <rect x="330" y="95" width="160" height="44" transform="rotate(-14 330 95)" fill="#c8ff00" fill-opacity="0.26"/>
    <circle cx="670" cy="145" r="74" fill="#c8ff00" fill-opacity="0.18"/>
  </svg>
  <svg id="geo2" class="geoMidLeft" data-speed="-0.12" viewBox="0 0 600 600" fill="none">
    <polygon points="0,80 340,180 240,420 0,340" fill="#ff6b57" fill-opacity="0.16"/>
    <rect x="90" y="290" width="290" height="90" transform="rotate(11 90 290)" fill="#b9a7ff" fill-opacity="0.2"/>
    <circle cx="145" cy="165" r="56" fill="#c8ff00" fill-opacity="0.2"/>
  </svg>
  <svg id="geo3" class="geoBottomRight" data-speed="0.1" viewBox="0 0 700 500" fill="none">
    <polygon points="220,120 700,40 700,460 350,480" fill="#c8ff00" fill-opacity="0.12"/>
    <rect x="380" y="190" width="240" height="140" transform="rotate(-9 380 190)" fill="#b9a7ff" fill-opacity="0.18"/>
    <circle cx="515" cy="340" r="68" fill="#ff6b57" fill-opacity="0.2"/>
  </svg>
</div>

<div class="pageLayer">
  <header class="navBar">
    <div class="navInner">
      <a class="brand" href="/">
        <img src="${logoUrl}" alt="LastCart">
        <div>
          <div class="brandText">LASTCART</div>
          <div class="brandTag">SURPLUS MARKETPLACE</div>
        </div>
      </a>
      <nav class="navMenu" aria-label="Main navigation">
        <a class="navLink" href="#how-it-works"><span class="idx">01</span>How It Works</a>
        <a class="navLink" href="#roles"><span class="idx">02</span>Roles</a>
        <a class="navLink" href="#download"><span class="idx">03</span>Install</a>
        <a class="navLink" href="/billing"><span class="idx">04</span>Web Billing</a>
        <a class="navLink" href="/privacy"><span class="idx">05</span>Privacy</a>
      </nav>
      <div class="navRight">
        <a class="btn btnNeon navInstall" href="/download">Install App<span class="deskOnly"> &middot; APK / iOS</span> <span>&#8599;</span></a>
        <button id="menuBtn" type="button" class="menuBtn" aria-expanded="false" aria-controls="drawer">Menu</button>
      </div>
    </div>
    <nav id="drawer" class="drawer" aria-label="Mobile menu">
      <a class="drawerLime" href="/download">Install App (Android APK / iOS PWA) &#8599;</a>
      <a href="#how-it-works">01 // How LastCart Works</a>
      <a href="#roles">02 // Shoppers &amp; Shopkeepers</a>
      <a href="#download">03 // Install Android &amp; iOS</a>
      <a href="/billing">04 // Web Billing Portal &#8599;</a>
      <a href="/privacy">05 // Privacy Policy &amp; Account Deletion</a>
      <a href="/terms">06 // Marketplace Terms</a>
    </nav>
  </header>

  <main>
    <section class="wrap hero">
      <div class="heroMeta">
        <span class="monoStamp">0% ORDER COMMISSION // PAY AT COUNTER</span>
        <span class="monoNote">VERIFIED SHOPS &middot; EN / HI / MR VOICE-TO-LIST</span>
      </div>

      <h1 class="heroDisplay" aria-label="Fresh daily surplus food. Zero cut.">
        <span class="displayLine" data-shift="0.06">FRESH DAILY</span>
        <span class="displayLine indent" data-shift="-0.08"><em class="serifMix">surplus</em> FOOD.</span>
        <span class="displayLine rightPush" data-shift="0.05">ZERO CUT.</span>
      </h1>

      <div class="heroLower">
        <div class="heroCopyBlock reveal in">
          <p class="heroLead">LastCart connects neighborhood shoppers directly with verified local bakeries, grocers, dairies, and kitchens turning unsold end-of-day stock into hyper-local pickup offers.</p>
          <div class="heroActions">
            <a class="btn btnHeroInstall" href="/download">
              <span>INSTALL LASTCART APP<span class="heroBtnMeta">ANDROID RELEASE APK (v${escHtml(latestVersion)}) &middot; IPHONE SAFARI PWA</span></span>
              <span style="font-size:1.35rem">&#8599;</span>
            </a>
            <div class="heroSubActions">
              <a class="btn btnLilac" href="/download/android">Android APK <span>&#8595;</span></a>
              <a class="btn btnDark" href="/billing">Web Billing <span>&#8599;</span></a>
            </div>
          </div>
        </div>

        <div class="factsAsym reveal in">
          <div class="factBlock factA">
            <span class="factLbl">PLATFORM FEE PER PICKUP</span>
            <span class="factNum">0%</span>
            <span class="factSub">Shoppers pay Cash or Shop UPI directly at the counter.</span>
          </div>
          <div class="factBlock factB">
            <span class="factLbl">MARKDOWN RULE</span>
            <span class="factNum">15%+</span>
            <span class="factSub">Minimum discount floor on every listing &amp; Surprise Bag.</span>
          </div>
          <div class="factBlock factC">
            <span class="factLbl">STARTER ACCESS</span>
            <span class="factNum">3 FREE</span>
            <span class="factSub">Complimentary listing credits for every verified shop.</span>
          </div>
          <div class="factBlock factD">
            <span class="factLbl">COUNTER HANDOVER</span>
            <span class="factNum">QR + CODE</span>
            <span class="factSub">Single-use pickup token verified at counter; stock updates live.</span>
          </div>
        </div>
      </div>
    </section>

    <div class="tickerWrap" aria-hidden="true">
      <div class="tickerBand">
        <div class="tickerTrack">
          <span class="tickerItem">ZERO COMMISSION PICKUPS <i class="tickerMark"></i> 15%+ DISCOUNT FLOOR <i class="tickerMark"></i> EN · HI · MR VOICE-TO-LIST <i class="tickerMark"></i> DEAL RADAR MAP <i class="tickerMark"></i> HAPPY HOUR DROPS <i class="tickerMark"></i> SINGLE-USE QR VERIFY <i class="tickerMark"></i> WORKERS AI SAFETY CHECKS</span>
          <span class="tickerItem">ZERO COMMISSION PICKUPS <i class="tickerMark"></i> 15%+ DISCOUNT FLOOR <i class="tickerMark"></i> EN · HI · MR VOICE-TO-LIST <i class="tickerMark"></i> DEAL RADAR MAP <i class="tickerMark"></i> HAPPY HOUR DROPS <i class="tickerMark"></i> SINGLE-USE QR VERIFY <i class="tickerMark"></i> WORKERS AI SAFETY CHECKS</span>
        </div>
      </div>
    </div>

    <section id="how-it-works" class="wrap sec">
      <div class="secHeader reveal">
        <div>
          <span class="secIndex">01 // ARCHITECTURE</span>
          <h2 class="secTitle">BUILT FOR <em>real</em> SHOPS.</h2>
        </div>
        <p class="secLead">No middleman delivery fleet, no warehouse markups, and no daily admin bloat. Three direct mechanics connect surplus shelves to nearby footfall.</p>
      </div>

      <div class="flowStack">
        <div class="flowRow reveal">
          <div class="stepBigNum r1Num"><span class="stepSubTag">STEP 01 / 03</span><span>01</span></div>
          <article class="stepPanel r1Main">
            <h3>Speak or pack surplus in English, Hindi, or Marathi</h3>
            <p>Hold the mic in Voice-to-List to populate product name, stock, MRP, discounted price, and expiry date, or bundle multiple items inside a Surprise Bag. Every item requires Veg, Non-Veg, Vegan, Eggless, or Jain tagging and passes automated Workers AI text and photo safety checks.</p>
          </article>
          <aside class="stepAside r1Aside">
            <span>INPUT CHANNELS</span>
            <span>VOICE-TO-LIST (EN / HI / MR) &middot; SURPRISE BAGS &middot; 9:16 WHATSAPP &amp; IG STORY FLYERS</span>
          </aside>
        </div>

        <div class="flowRow reveal">
          <aside class="stepAside r2Aside">
            <span>PRICE &amp; DISCOVERY</span>
            <span>MINIMUM 15% OFF MRP FLOOR &middot; OPTIONAL HAPPY HOUR EXTRA DROP UP TO 2 DAYS PRIOR</span>
          </aside>
          <article class="stepPanel r2Main">
            <h3>Discover live neighborhood drops by Radar or Craving Alerts</h3>
            <p>Shoppers filter nearby open shops on Deal Radar by dietary tags and distance, or set Smart Craving Alerts for specific foods and discount thresholds to trigger push alerts the moment matching stock goes live.</p>
          </article>
          <div class="stepBigNum r2Num"><span class="stepSubTag">STEP 02 / 03</span><span>02</span></div>
        </div>

        <div class="flowRow reveal">
          <div class="stepBigNum r3Num"><span class="stepSubTag">STEP 03 / 03</span><span>03</span></div>
          <article class="stepPanel r3Main">
            <h3>Pay the counter directly. Scan QR to redeem.</h3>
            <p>Shoppers lock a pickup reservation, arrive at the store before closing, and pay Cash or Shop UPI straight to the merchant. Scanning the single-use QR or 6-character code deducts live inventory immediately.</p>
          </article>
          <aside class="stepAside r3Aside">
            <span>SETTLEMENT</span>
            <span>0% ORDER CUT &middot; BULK CLOSING-TIME STOCK CLEARANCE &middot; LIVE INVENTORY SYNC</span>
          </aside>
        </div>
      </div>
    </section>

    <section id="roles" class="wrap sec">
      <div class="roleLayout">
        <div class="roleSticky reveal">
          <div>
            <span class="secIndex">02 // TWO INTERFACES</span>
            <h2 class="secTitle">SHOPPERS <em>&amp;</em> SHOPS.</h2>
          </div>
          <p class="secLead" style="justify-self:start">One mobile app switches cleanly between local deal discovery and full counter-ready merchant operations.</p>
          <div class="tabBar" role="tablist" aria-label="Choose role features">
            <button id="tabShoppers" type="button" class="tabBtn activeNeon" role="tab" aria-selected="true">For Shoppers</button>
            <button id="tabShopkeepers" type="button" class="tabBtn" role="tab" aria-selected="false">For Shopkeepers</button>
          </div>
          <a class="btn btnNeon" href="/download">Install App Now <span>&#8599;</span></a>
        </div>

        <div>
          <div id="panelShoppers" class="bentoAsym">
            <article class="bTile bSpan7 bNeon reveal in">
              <span class="bTag">01 // DEAL RADAR</span>
              <h3>Live local map &amp; open-shop hours</h3>
              <p>See active neighborhood stores near your location, check live opening and closing times, and jump straight to directions before pickup closes.</p>
            </article>
            <article class="bTile bSpan5 bLilac bOffsetDown reveal in">
              <span class="bTag">02 // CRAVING ALERTS</span>
              <h3>Trigger-based food alerts</h3>
              <p>Watch for specific items within your radius and target discount percentage instead of checking feeds manually.</p>
            </article>
            <article class="bTile bSpan5 bCoral reveal in">
              <span class="bTag">03 // DIETARY RULES</span>
              <h3>Veg, Vegan, Eggless &amp; Jain</h3>
              <p>Mandatory dietary classification lets shoppers filter deals cleanly with zero guesswork.</p>
            </article>
            <article class="bTile bSpan7 bObsidian bOffsetDown reveal in">
              <span class="bTag">04 // PICKUP PASS</span>
              <h3>Zero app payment markups</h3>
              <p>Reserve stock in-app, receive a single-use QR and 6-character code, and pay the shopkeeper directly on arrival.</p>
            </article>
          </div>

          <div id="panelShopkeepers" class="bentoAsym" hidden>
            <article class="bTile bSpan7 bLilac">
              <span class="bTag">01 // VOICE-TO-LIST</span>
              <h3>Speak once in EN, HI, or MR</h3>
              <p>Dictate quantities, MRP, discounted price, and expiry dates — or add multiple Surprise Bag items sequentially by voice.</p>
            </article>
            <article class="bTile bSpan5 bCoral bOffsetDown">
              <span class="bTag">02 // HAPPY HOUR</span>
              <h3>Automated price boosts</h3>
              <p>Schedule an additional pre-closing cut starting at 15%+ extra off up to 2 days ahead of expiry, with push notifications to followers.</p>
            </article>
            <article class="bTile bSpan5 bNeon">
              <span class="bTag">03 // STORY FLYERS</span>
              <h3>9:16 Status &amp; Story exports</h3>
              <p>Generate and save high-contrast promotional images with shop name, discount, and deep link ready for WhatsApp or Instagram.</p>
            </article>
            <article class="bTile bSpan7 bObsidian bOffsetDown">
              <span class="bTag">04 // COUNTER VERIFY</span>
              <h3>Back-to-back QR &amp; bulk closing clear</h3>
              <p>Inspect reserved pickup details before confirming, decrement stock automatically per scan, or hold to bulk mark closing stock out.</p>
            </article>
          </div>
        </div>
      </div>
    </section>

    <section id="download" class="wrap sec">
      <div class="secHeader reveal">
        <div>
          <span class="secIndex">03 // MOBILE INSTALLER</span>
          <h2 class="secTitle">GET <em>the</em> APP.</h2>
        </div>
        <p class="secLead">One stable mobile link for Android and Apple devices. Automatically resolves to Google Play Store, Apple App Store, or direct signed Android APK builds.</p>
      </div>

      <div class="installGrid">
        <article class="installCard installAndroid reveal">
          <div>
            <span class="monoStamp neon">ANDROID // PLAY STORE &amp; APK</span>
            <h3 style="margin-top:1.15rem">ANDROID MOBILE</h3>
            <p style="margin-top:.85rem">Install directly on Android phones. Uses signed Android release APK distribution pre-launch and redirects straight to Google Play once live.</p>
          </div>
          <div style="display:grid;gap:.85rem">
            <span class="installMeta">PACKAGE: com.lastcart.mobile &middot; /download/android</span>
            <a class="btn btnNeon installBtnHero" href="/download/android">INSTALL ANDROID APK (v${escHtml(latestVersion)}) <span>&#8595;</span></a>
          </div>
        </article>

        <article class="installCard installIos reveal">
          <div>
            <span class="monoStamp" style="background:var(--black);color:var(--lilac)">APPLE // SAFARI WEB APP (PWA)</span>
            <h3 style="margin-top:1.15rem">IPHONE &amp; IPAD</h3>
            <p style="margin-top:.85rem">Run directly in Safari and tap <strong>Share &rarr; Add to Home Screen</strong> to install the full-screen LastCart app on iOS with zero App Store required.</p>
          </div>
          <div style="display:grid;gap:.85rem">
            <span class="installMeta">PWA ROUTE: /app/ &middot; STANDALONE MODE</span>
            <a class="btn btnDark installBtnHero" href="/app/">INSTALL IOS WEB APP (PWA) <span>&#8599;</span></a>
          </div>
        </article>
      </div>
    </section>

    <section id="portal" class="portalSection">
      <div class="wrap portalGrid">
        <div class="reveal">
          <span class="monoStamp">04 // WEB ACCOUNT &amp; SAFETY HUB</span>
          <h2 class="portalTitle" style="margin-top:1rem">BILLING, PRIVACY &amp; SAFETY.</h2>
          <p class="portalCopy">Every verified shop receives 3 complimentary listing credits. Upgrades to Pro Monthly, Pro Annual, or single non-expiring credits happen securely on the web portal, email itemized receipts automatically, and sync immediately to iOS and Android.</p>
          <div class="heroActions" style="margin-top:1.75rem">
            <a class="btn btnHeroInstall" href="/download">Install LastCart App <span>&#8599;</span></a>
            <div class="heroSubActions">
              <a class="btn btnDark" href="/billing">Web Billing Portal <span>&#8599;</span></a>
              <a class="btn btnCoral" href="/privacy#delete-account">Account Deletion <span>&#8594;</span></a>
            </div>
          </div>
        </div>

        <div class="portalLinks reveal">
          <a class="portalCard" href="/billing">
            <h3>Web Billing &amp; Receipts &#8594;</h3>
            <p>Sign in with Email or Google to inspect active plans, pay via Direct UPI or Razorpay, or download itemized receipts.</p>
          </a>
          <a class="portalCard ivoryCard" href="/privacy">
            <h3>Privacy Policy &amp; Data Safety &#8594;</h3>
            <p>Full disclosure of location, camera, microphone, push notifications, and in-app / manual account deletion.</p>
          </a>
          <a class="portalCard coralCard" href="/terms">
            <h3>Marketplace Rules &amp; Terms &#8594;</h3>
            <p>Automated Workers AI text &amp; photo moderation rules, allergen duties, and 0% pickup commission terms.</p>
          </a>
        </div>
      </div>
    </section>
  </main>

  <footer class="footer">
    <div class="wrap">
      <div class="footerTop">
        <div>
          <span class="monoStamp neon">05 // NAVIGATION</span>
          <p class="footerNote">&copy; 2026 LastCart &middot; Package <code>com.lastcart.mobile</code> &middot; Hosted on Cloudflare</p>
        </div>
        <div class="footerCol">
          <a href="/download">Install App &#8599;</a>
          <a href="/billing">Web Billing Portal &#8599;</a>
          <a href="/privacy">Privacy Policy</a>
          <a href="/privacy#delete-account">Delete Account</a>
          <a href="/terms">Marketplace Terms</a>
        </div>
      </div>
      <div class="megaWord" aria-hidden="true">LAST<span>CART</span></div>
    </div>
  </footer>
  <div class="mobileInstallDock">
    <div class="dockMeta">
      <span class="dockSub">ANDROID APK &middot; IOS PWA</span>
      <span class="dockTitle">GET LASTCART APP</span>
    </div>
    <a class="btn btnNeon dockBtn" href="/download">INSTALL APP &#8599;</a>
  </div>
</div>

<script>
const s1 = document.getElementById('s1');
const s2 = document.getElementById('s2');
const s3 = document.getElementById('s3');
const geos = Array.from(document.querySelectorAll('.geoStage svg'));
const shifts = Array.from(document.querySelectorAll('[data-shift]'));
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const menuBtn = document.getElementById('menuBtn');
const drawer = document.getElementById('drawer');
if (menuBtn && drawer) {
  menuBtn.addEventListener('click', () => {
    const open = drawer.classList.toggle('open');
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  drawer.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
    drawer.classList.remove('open');
    menuBtn.setAttribute('aria-expanded', 'false');
  }));
}

const tabShoppers = document.getElementById('tabShoppers');
const tabShopkeepers = document.getElementById('tabShopkeepers');
const panelShoppers = document.getElementById('panelShoppers');
const panelShopkeepers = document.getElementById('panelShopkeepers');
function switchRole(role) {
  const isShopper = role === 'shoppers';
  tabShoppers.className = 'tabBtn' + (isShopper ? ' activeNeon' : '');
  tabShopkeepers.className = 'tabBtn' + (!isShopper ? ' activeLilac' : '');
  tabShoppers.setAttribute('aria-selected', String(isShopper));
  tabShopkeepers.setAttribute('aria-selected', String(!isShopper));
  panelShoppers.hidden = !isShopper;
  panelShopkeepers.hidden = isShopper;
  (isShopper ? panelShoppers : panelShopkeepers).querySelectorAll('.bTile').forEach(el => el.classList.add('in'));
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
  }, { threshold: 0.01, rootMargin: '80px 0px 80px 0px' });
  revealEls.forEach(el => io.observe(el));
}

let ticking = false;
function frame() {
  ticking = false;
  const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const y = window.scrollY || 0;
  const p = Math.min(1, Math.max(0, y / max));
  if (p > 0.88) {
    revealEls.forEach(el => el.classList.add('in'));
  }
  if (s1) s1.style.transform = 'scaleX(' + Math.min(1, p * 3).toFixed(4) + ')';
  if (s2) s2.style.transform = 'scaleX(' + Math.max(0, Math.min(1, (p - 0.333) * 3)).toFixed(4) + ')';
  if (s3) s3.style.transform = 'scaleX(' + Math.max(0, Math.min(1, (p - 0.666) * 3)).toFixed(4) + ')';
  if (reduced) return;
  geos.forEach((g, idx) => {
    const sp = parseFloat(g.getAttribute('data-speed') || '0');
    const dy = (y * sp).toFixed(1);
    const rot = ((idx % 2 === 0 ? 1 : -1) * p * 12).toFixed(2);
    g.style.transform = 'translate3d(0,' + dy + 'px,0) rotate(' + rot + 'deg)';
  });
  shifts.forEach(line => {
    if (window.innerWidth <= 960) {
      line.style.transform = '';
      return;
    }
    const rate = parseFloat(line.getAttribute('data-shift') || '0');
    const dx = Math.max(-48, Math.min(48, y * rate)).toFixed(1);
    line.style.transform = 'translate3d(' + dx + 'px,0,0)';
  });
}
window.addEventListener('scroll', () => {
  if (!ticking) {
    ticking = true;
    requestAnimationFrame(frame);
  }
}, { passive: true });
frame();
</script>
</html>`
}

export const homePage = renderHomePage()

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

/** @param {{ origin?: string, env?: Record<string, any> }} [opts] */
export function renderTermsPage({ origin = 'https://lastcart.pages.dev', env = {} } = {}) {
  const title = 'LastCart Terms & Marketplace Rules'
  const description = 'Marketplace terms, automated safety moderation policy, 0% counter commission rules, and shopkeeper responsibilities on LastCart.'
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
${seoHeadTags({ origin, path: '/terms', title, description, verificationToken: env.GOOGLE_SITE_VERIFICATION })}
<style>${legalStyle}</style>
<main>
  <nav class="nav">
    <a class="pill" href="/">Home</a>
    <a class="pill" href="/download">Install App</a>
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
}

export const termsPage = renderTermsPage()

/** @param {{ origin?: string, env?: Record<string, any> }} [opts] */
export function renderPrivacyPage({ origin = 'https://lastcart.pages.dev', env = {} } = {}) {
  const title = 'LastCart Privacy Policy'
  const description = 'Data collection, location/camera/microphone permissions, security protections, and account deletion process for LastCart mobile app and web portal.'
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
${seoHeadTags({ origin, path: '/privacy', title, description, verificationToken: env.GOOGLE_SITE_VERIFICATION })}
<style>${legalStyle}</style>
<main>
  <nav class="nav">
    <a class="pill" href="/">Home</a>
    <a class="pill" href="/download">Install App</a>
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
    <p>LastCart never sells your personal data. Data is processed only by core infrastructure providers required to operate the service: <strong>Google Firebase Authentication</strong> (email &amp; Google sign-in), <strong>Cloudflare Workers, D1 &amp; Workers AI</strong> (hosting, encrypted storage, voice parsing, and image safety checks), <strong>Expo Push Notifications</strong> (push delivery), and <strong>Direct UPI verification / Razorpay</strong> (only when a shopkeeper completes web billing).</p>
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
}

export const privacyPage = renderPrivacyPage()

export function safeExternalHttpsUrl(raw) {
  const s = String(raw || '').trim()
  if (!s) return null
  try {
    const u = new URL(s)
    return u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}

/** @param {{ platform?: string, origin?: string, env?: Record<string, any> }} [opts] */
export function renderDownloadPage({ platform = '', origin = 'https://lastcart.pages.dev', env = {} } = {}) {
  const esc = escHtml
  const title = 'Install LastCart — Android & Apple iOS Mobile App'
  const description = 'Download LastCart for Android (APK / Google Play) and Apple iOS (TestFlight / App Store). Discover fresh local surplus food deals with 0% commission.'
  const latestVersion = String(env.LATEST_APP_VERSION || '1.0.0').trim() || '1.0.0'
  const androidStore = safeExternalHttpsUrl(env.ANDROID_STORE_URL)
  const androidApk = safeExternalHttpsUrl(env.ANDROID_APK_URL)
  const iosStore = safeExternalHttpsUrl(env.IOS_STORE_URL)
  const selected = String(platform || '').toLowerCase()
  const androidHref = androidStore || androidApk || ''
  const androidLabel = androidStore ? 'Open on Google Play ↗' : androidApk ? 'Download Signed APK ↗' : 'Android Release Preparing'
  const iosLabel = iosStore ? 'Open on Apple App Store ↗' : 'App Store Release Preparing'

  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
${seoHeadTags({ origin, path: '/download', title, description, verificationToken: env.GOOGLE_SITE_VERIFICATION })}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;600;700&family=Space+Grotesk:wght@400;500;700&family=Syne:wght@700;800&display=swap">
<style>
:root{color-scheme:dark;--black:#070807;--surface:#10120f;--ivory:#f3efe6;--muted:#a6aa9b;--neon:#c8ff00;--lilac:#b9a7ff;--coral:#ff6b57;--display:'Syne',system-ui,sans-serif;--serif:'Instrument Serif',Georgia,serif;--sans:'Space Grotesk',system-ui,sans-serif;--mono:'JetBrains Mono',ui-monospace,monospace}
*{box-sizing:border-box;border-radius:0}
html,body{margin:0;width:100%;max-width:100%;overflow-x:clip;background:var(--black);color:var(--ivory);font:400 16px/1.55 var(--sans);-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
.wrap{max-width:84rem;margin:0 auto;padding:1.5rem clamp(1.25rem,4vw,3.5rem) 4.5rem;display:grid;gap:2.25rem}
.topBar{display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;padding:.5rem 0}
.brand{display:inline-flex;align-items:center;gap:.75rem}
.brand img{width:40px;height:40px;display:block;background:transparent;padding:0;object-fit:contain}
.brandName{font-family:var(--display);font-weight:800;font-size:1.3rem;letter-spacing:-.04em}
.navRow{display:flex;gap:1.2rem;flex-wrap:wrap;font-family:var(--mono);font-size:.75rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase}
.navRow a:hover{color:var(--neon)}
.heroTitle{margin:0;font-family:var(--display);font-weight:800;font-size:clamp(2.2rem,8vw,5.5rem);line-height:.92;letter-spacing:-.04em;text-transform:uppercase}
.heroTitle em{font-family:var(--serif);font-style:italic;font-weight:400;text-transform:lowercase;color:var(--lilac)}
.stamp{display:inline-block;padding:.45rem .8rem;background:var(--neon);color:var(--black);font-family:var(--mono);font-size:.72rem;font-weight:700;letter-spacing:.15em;text-transform:uppercase;width:fit-content}
.grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:1.25rem;align-items:stretch}
.card{min-width:0;padding:clamp(1.4rem,3vw,2.25rem);display:grid;gap:1rem;align-content:space-between}
.android{grid-column:span 7;background:var(--surface);box-shadow:7px 7px 0 var(--neon)}
.ios{grid-column:span 5;background:var(--lilac);color:var(--black);box-shadow:7px 7px 0 var(--coral)}
.card.focus{outline:3px solid var(--coral)}
.card h2{margin:0;font-family:var(--display);font-weight:800;font-size:clamp(1.6rem,3.4vw,2.5rem);line-height:.96;text-transform:uppercase}
.card p{margin:0;font-size:.96rem;line-height:1.55}
.meta{font-family:var(--mono);font-size:.72rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase}
.btn{display:inline-flex;align-items:center;justify-content:space-between;gap:.9rem;padding:1.28rem 1.55rem;font-family:var(--mono);font-size:.88rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;transition:transform .18s cubic-bezier(.22,.61,.36,1),box-shadow .18s ease}
.btn:hover{transform:translate(-3px,-3px)}
.btnNeon{background:var(--neon);color:var(--black);box-shadow:5px 5px 0 var(--lilac)}
.btnBlack{background:var(--black);color:var(--ivory);box-shadow:5px 5px 0 var(--coral)}
.btnMuted{background:#1b1f18;color:var(--muted);cursor:default}
.noteBox{background:var(--surface);padding:1.4rem;display:grid;gap:.55rem;box-shadow:5px 5px 0 var(--coral)}
.noteBox p{margin:0;color:var(--muted);font-size:.92rem}
@media (max-width:860px){.android,.ios{grid-column:span 12}}
</style>
<main class="wrap">
  <header class="topBar">
    <a class="brand" href="/"><img src="${logoUrl}" alt="LastCart"><span class="brandName">LASTCART</span></a>
    <nav class="navRow">
      <a href="/">Home</a>
      <a href="/billing">Web Billing</a>
      <a href="/privacy">Privacy</a>
      <a href="/terms">Terms</a>
    </nav>
  </header>

  <section style="display:grid;gap:.85rem">
    <span class="stamp">MOBILE INSTALLER // v${esc(latestVersion)} // com.lastcart.mobile</span>
    <h1 class="heroTitle">INSTALL <em>lastcart</em> MOBILE.</h1>
    <p style="margin:0;color:var(--muted);max-width:44rem">Choose your phone platform below. Once the Google Play Store and Apple App Store listings go live, <code>/download/android</code> and <code>/download/ios</code> redirect automatically to the official store pages.</p>
  </section>

  <section class="grid">
    <article class="card android${selected === 'android' ? ' focus' : ''}">
      <div style="display:grid;gap:.85rem">
        <span class="stamp">ANDROID // GOOGLE PLAY &amp; SIGNED APK</span>
        <h2>ANDROID MOBILE</h2>
        <p>${androidStore ? 'Available on Google Play Store. Tap below to open the official Play Store installer.' : androidApk ? 'Direct signed Android release APK is ready to download and install cleanly.' : 'Signed Android release builds use com.lastcart.mobile. Add ANDROID_APK_URL for direct APK downloads or ANDROID_STORE_URL once published to Google Play to auto-redirect all Android visitors.'}</p>
      </div>
      <div style="display:grid;gap:.85rem">
        <span class="meta">ID: com.lastcart.mobile &middot; v${esc(latestVersion)}</span>
        ${androidHref ? `<a class="btn btnNeon" href="${esc(androidHref)}">${androidLabel}</a>` : `<span class="btn btnMuted">${androidLabel}</span>`}
      </div>
    </article>

    <article class="card ios${selected === 'ios' ? ' focus' : ''}">
      <div style="display:grid;gap:.85rem">
        <span class="stamp" style="background:var(--black);color:var(--ivory)">APPLE // SAFARI PWA${iosStore ? ' &amp; APP STORE' : ''}</span>
        <h2>IPHONE &amp; IPAD</h2>
        <p>${iosStore ? 'Available via Apple App Store. Tap below to install on iPhone or iPad, or launch the browser PWA directly.' : 'Open the Web App (PWA) in Safari, then tap Share &rarr; Add to Home Screen to install LastCart as a full-screen iPhone/iPad app.'}</p>
      </div>
      <div style="display:grid;gap:.85rem">
        <span class="meta">PWA: /app/ &middot; v${esc(latestVersion)}</span>
        ${iosStore ? `<a class="btn btnBlack" href="${esc(iosStore)}">${iosLabel}</a>` : `<a class="btn btnBlack" href="/app/">Launch iOS Web App (PWA) &#8599;</a>`}
      </div>
    </article>
  </section>

  <section class="noteBox">
    <span class="meta" style="color:var(--neon)">USE IN BROWSER OR ALREADY INSTALLED?</span>
    <p>Launch the LastCart Web App directly, open the native app via deep link, or manage shopkeeper billing &amp; receipts online.</p>
    <div style="display:flex;gap:.85rem;flex-wrap:wrap;margin-top:.35rem">
      <a class="btn btnNeon" href="/app/">Open Web App (PWA) &#8599;</a>
      <a class="btn btnBlack" href="lastcart://">Open Native App &#8599;</a>
      <a class="btn btnBlack" href="/billing">Web Billing Portal &#8599;</a>
    </div>
  </section>
</main></html>`
}

export function robotsTxt({ origin = 'https://lastcart.pages.dev', disallowAll = false } = {}) {
  if (disallowAll) {
    return 'User-agent: *\nDisallow: /\n'
  }
  const base = String(origin || 'https://lastcart.pages.dev').replace(/\/$/, '')
  return [
    'User-agent: *',
    'Allow: /',
    'Allow: /download',
    'Allow: /privacy',
    'Allow: /terms',
    'Allow: /billing',
    'Disallow: /v1/',
    'Disallow: /api/',
    'Disallow: /operator',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n')
}

export function sitemapXml(origin = 'https://lastcart.pages.dev') {
  const base = String(origin || 'https://lastcart.pages.dev').replace(/\/$/, '')
  const today = '2026-12-30'
  const entries = ['/', '/download', '/billing', '/privacy', '/terms']
  const body = entries.map(p => `  <url><loc>${escHtml(base + p)}</loc><lastmod>${today}</lastmod></url>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`
}

export const ogBannerSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" fill="none">
  <rect width="1200" height="630" fill="#070807"/>
  <polygon points="740,0 1200,0 1200,420 880,350" fill="#b9a7ff"/>
  <polygon points="820,270 1200,340 1200,630 690,540" fill="#ff6b57"/>
  <rect x="76" y="74" width="380" height="44" fill="#c8ff00"/>
  <text x="96" y="103" fill="#070807" font-family="monospace" font-size="22" font-weight="700" letter-spacing="3">0% ORDER COMMISSION</text>
  <text x="76" y="255" fill="#f3efe6" font-family="sans-serif" font-size="112" font-weight="800" letter-spacing="-4">LASTCART</text>
  <text x="76" y="340" fill="#c8ff00" font-family="sans-serif" font-size="56" font-weight="800" letter-spacing="-1">FRESH DAILY SURPLUS FOOD.</text>
  <text x="76" y="425" fill="#b9a7ff" font-family="monospace" font-size="28" font-weight="700">15%+ OFF MRP  //  PAY AT COUNTER  //  ZERO CUT</text>
  <rect x="76" y="485" width="440" height="66" fill="#c8ff00"/>
  <text x="104" y="527" fill="#070807" font-family="monospace" font-size="26" font-weight="700">LASTCART.PAGES.DEV</text>
</svg>`
