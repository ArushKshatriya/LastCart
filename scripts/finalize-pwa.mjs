import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const appOutDir = path.join(rootDir, 'apps', 'web', 'dist', 'app')
const iconsSrcDir = path.join(rootDir, 'apps', 'mobile', 'assets', 'pwa')
const indexPath = path.join(appOutDir, 'index.html')

if (!fs.existsSync(indexPath)) {
  throw new Error(`Missing exported Expo Web index.html at ${indexPath}`)
}

for (const icon of ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png']) {
  fs.copyFileSync(path.join(iconsSrcDir, icon), path.join(appOutDir, icon))
}

const manifest = {
  id: '/app/',
  name: 'LastCart — Surplus Food Deals',
  short_name: 'LastCart',
  description: 'Hyper-local surplus food marketplace. Reserve fresh daily items at 15%+ off and pay directly at pickup with 0% commission.',
  start_url: '/app/',
  scope: '/app/',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#080908',
  theme_color: '#080908',
  categories: ['food', 'shopping'],
  icons: [
    { src: '/app/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/app/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/app/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}
fs.writeFileSync(path.join(appOutDir, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2) + '\n')

const serviceWorker = `const CACHE_NAME = 'lastcart-pwa-v1'
const APP_SHELL = [
  '/app/',
  '/app/index.html',
  '/app/manifest.webmanifest',
  '/app/apple-touch-icon.png',
  '/app/icon-192.png',
  '/app/icon-512.png',
]

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).catch(() => {}).then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))),
    ).then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/v1/') || url.pathname.startsWith('/api/')) return

  if (req.mode === 'navigate' && url.pathname.startsWith('/app')) {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok) {
            const copy = res.clone()
            void caches.open(CACHE_NAME).then(cache => cache.put('/app/index.html', copy))
          }
          return res
        })
        .catch(() => caches.match('/app/index.html')),
    )
    return
  }

  if (url.pathname.startsWith('/app/_expo/') || url.pathname.startsWith('/app/assets/') || APP_SHELL.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then(cached => cached || fetch(req).then(res => {
        if (res.ok) {
          const copy = res.clone()
          void caches.open(CACHE_NAME).then(cache => cache.put(req, copy))
        }
        return res
      })),
    )
  }
})
`
fs.writeFileSync(path.join(appOutDir, 'sw.js'), serviceWorker)

let html = fs.readFileSync(indexPath, 'utf8')
html = html.replace(
  /<meta name="viewport" content="[^"]*"\s*\/?>/i,
  '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=5, viewport-fit=cover" />',
)

const pwaMeta = [
  '<meta name="theme-color" content="#080908" />',
  '<meta name="mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
  '<meta name="apple-mobile-web-app-title" content="LastCart" />',
  '<meta name="description" content="LastCart Web App — Hyper-local surplus food marketplace. Reserve fresh items at 15%+ off and pay directly at counter." />',
  '<meta property="og:title" content="LastCart Web App — Surplus Food Deals" />',
  '<meta property="og:image" content="https://lastcart.pages.dev/og-banner.png" />',
  '<link rel="manifest" href="/app/manifest.webmanifest" />',
  '<link rel="apple-touch-icon" sizes="180x180" href="/app/apple-touch-icon.png" />',
].join('\n    ')

if (!html.includes('manifest.webmanifest')) {
  html = html.replace('</head>', `    ${pwaMeta}\n  </head>`)
}

const swRegister = `<script>if('serviceWorker'in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/app/sw.js',{scope:'/app/'}).catch(function(){});});}</script>`
if (!html.includes('/app/sw.js')) {
  html = html.replace('</body>', `    ${swRegister}\n  </body>`)
}

fs.writeFileSync(indexPath, html)
console.log('Finalized PWA assets and manifest at', appOutDir)
