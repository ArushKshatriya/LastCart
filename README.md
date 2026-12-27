# LastCart

**Live Website & App Portal:** [https://lastcart.pages.dev/](https://lastcart.pages.dev/) · [Mobile Installer](https://lastcart.pages.dev/download) · [Web Billing](https://lastcart.pages.dev/billing) · [Privacy Policy](https://lastcart.pages.dev/privacy)

LastCart is a pickup-first marketplace for surplus and near-expiry food, with a native Expo customer & shopkeeper app, a Hono Cloudflare Worker API, D1 SQL migrations, and an operator review console (`/operator`).

## Run locally

Use Node 22.13+ (built-in `node:sqlite` is used automatically for local dev and tests, with a Python 3 `sqlite3` fallback). The mobile app uses Expo SDK 58.

From the repository root:

```sh
npm ci
npm test
```

Start the local API server (PowerShell):

```powershell
$env:PICKUP_SECRET = (node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
$env:MERCHANT_KEY = (node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")
$env:OPERATOR_KEY = (node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")
# Optional: enable unpaid test reservations locally
$env:ALLOW_TEST_RESERVATIONS = "1"
npm run api:local
```

Keep the same `PICKUP_SECRET` across restarts for existing reservations. The local API uses SQLite (`apps/api/.wrangler/preview.sqlite`), applies all migrations (`0001`–`0010`), loads seeded inventory on first start, and listens at `http://localhost:8787`.

- Health check: `http://localhost:8787/health`
- Operator console: `http://localhost:8787/operator` (review pending listings, merchant applications, suspend shops, and view/revoke merchant keys)

Start the Expo mobile app in a second terminal:

```sh
cd apps/mobile
# Set EXPO_PUBLIC_API_URL=http://127.0.0.1:8787 (or http://10.0.2.2:8787 for Android emulator)
npx expo start
```

For a physical device on a trusted LAN, set `LASTCART_LOCAL_HOST=0.0.0.0` for the local API and use your workstation LAN IP in `EXPO_PUBLIC_API_URL`. Without `EXPO_PUBLIC_API_URL`, the app opens with offline demo data.

## Flow overview

1. **Discover deals** by preset locality, address search, or GPS radius on Explore and Radar (filter by Single items or Surprise bags, see pickup windows vs. expiry, follow favourite shops for instant drop alerts, and open Google Maps Directions).
2. **Inspect a deal** in the detail sheet (full description, pickup window, expiry countdown, directions, follow toggle, notes, address, optional shop phone, report button).
3. **Shopkeeper onboarding & listings** inside the in-app Shopkeeper dashboard (list single items or Surprise bags with separate pickup open/close times and expiry, duplicate/relist previous batches in one tap, redeem pickups via 6-char code or native QR camera scan, and edit unmatched addresses).
4. **Operator review** via `/operator` to approve/reject pending listings and manage or revoke merchant API keys.
5. **Pickup redemption** supports either the 64-char HMAC QR hex code or the short 6-character alphanumeric pickup code.

## Tests & docs

`npm test` runs the canonical reference HTML checksum, shared catalog tests, and full Hono/SQLite API integration tests.

- [Roadmap](ROADMAP.md)
- [Architecture](ARCHITECTURE.md)
- [API](API.md)
- [Database](DATABASE.md)
- [Security](SECURITY.md)
- [Deployment](DEPLOYMENT.md)
