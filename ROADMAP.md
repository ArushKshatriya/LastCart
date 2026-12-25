# Roadmap

- [x] Keep the canonical HTML reference byte-for-byte intact, including artwork and both hero campaigns.
- [x] Build the native Expo customer experience with campaign carousel, catalogue, search, filters, illustrated radar, product sheets and saved items.
- [x] Apply the LC cart mark across the native app and merchant pages. Add 2.5-second home banner rotation.
- [x] Upgrade to Expo SDK 58, align native dependencies and verify the Android bundle through Metro.
- [x] Implement Hono/Zod API, SQL migrations and local inventory seed. Add indexed availability, FTS5, distance filtering and cursor paging.
- [x] Connect discovery, pickup history, cancellation and QR display to the native app. Remove the shopper cart and disable new unpaid reservations on the public API.
- [x] Implement local guest session authorization, atomic stock reservations, idempotency, expiry, cancellation and single-use pickup redemption.
- [x] Implement the merchant console for listing batches, stock adjustments, suspensions and pickup redemption.
- [x] Verify HTTP-handler integration against SQLite including concurrent contention, authorization, replay and recall.
- [ ] Install all dependencies, generate a lockfile, and verify Metro, native builds, QR rendering and camera scanning on devices.
- [ ] Verify migrations and concurrency in Wrangler/D1. Move ordinary database queries to Drizzle when dependency resolution is available and keep critical atomic SQL explicit.
- [x] Add operator-issued verified-shop access keys, rate limit bindings, audit events, in-app pickup notification preferences and listing reports.
- [x] Add a role chooser and full-screen customer and shopkeeper account entry, with Google OAuth support and a merchant setup route.
- [x] Add Better Auth email verification and password reset, shop applications and operator approval, and per-shop merchant membership.
- [ ] Verify real email delivery, merchant onboarding and Turnstile on a staged domain.
- [x] Add optional R2 image upload and serving, geographic discovery caching and Worker observability configuration.
- [x] Add street-level Radar, GPS centering, and verified shop discovery across adjustable radii. Support opted-in Expo Push delivery backed by FCM/APNs.
- [ ] Configure licensed map tiles, verified email, R2, caching and push credentials in staging. Test on devices.
- [x] Add CI workflow for tests and Android bundling.
- [x] Add a k6 staging discovery scenario and Wrangler migration checks in CI.
- [ ] Verify the latest CI run, test physical devices, load-test from Mumbai/Thane and stage production deployment.

- [x] Implement direct shop registration, versioned marketplace terms, three free listing credits per merchant account, plan entitlements, prohibited-listing checks and operator review.
- [ ] Connect a payment provider and verified webhooks for live checkout.

- [x] Add listing descriptions, notes, public shop contact opt-in, expiry countdowns, rounded discount validation, and a sold-out action.

- [x] Show merchant listing balances and Pro, with shopper reports, automatic hiding at two verified reports of the same type, and queued moderation emails.

- [x] Add native shop registration and a shopkeeper dashboard for listing products, inventory, billing balances, and pickup codes. Browser security challenges still use the merchant portal.
- [ ] Verify the native shopkeeper dashboard on a physical device, including Google sign-in in an installed Android build.
- [x] Hardening & UX pass: account deletion cleanup for sole shop owners, Google OAuth account deletion (`DELETE /v1/customer/account`), honest `Math.floor` discounts (≥15%), short 6-char pickup codes with rate-limited redemption, server-side `/v1/customer/stats`, anti-griefing report moderation, push retry dead-lettering with sub-second SQL timestamps, cross-locality discovery, per-account shop cap, operator credential listing/revocation & `/operator` review console, opt-in shop phone contact, leaner `ProductCard` without infinite zoom animations, and removal of unused NativeWind/Tailwind config.
- [x] Remove the legacy web merchant console (`/merchant`) in favor of the in-app Shopkeeper dashboard (lighter Worker bundle, in-app address editing, pending listing withdrawal, clear filters/saved actions, and confirmed destructive actions).
- [x] Add core marketplace features: native QR camera scanner (`expo-camera`), Surprise Bag / bundle listings, one-tap Duplicate/Relist batch templates, Follow-a-Shop with radius-aware drop push alerts, separate pickup window vs. expiry dates, and Google Maps Directions buttons.
- [x] Add post-pickup ratings (👍 / 👎 + tags) building verified shop scores, plus optional Veg / Non-Veg / Vegan / Jain / Eggless & allergen listing chips and Explore quick filters.
- [x] Add Radar map clustering, translucent search-radius circle overlay, and floating shop preview cards; `ending_soon` and `newest` deal sorting; shareable `lastcart://deal/<id>` deep links; recent places/searches and quick area presets; English/Hindi/Marathi i18n; and Amazon/Zepto-style rich Order History in Profile.
- [x] Prune leftover NativeWind/Tailwind packages from `package-lock.json`, add JSDoc/TypeScript `npm run typecheck` in CI, add pull-to-refresh (`RefreshControl`) and offline error banners across customer and shopkeeper screens, add automated 10-minute pickup expiry reminder pushes, and add a 7-day Shop Analytics tab in the Shopkeeper dashboard.
- [x] Add in-app Reserve for Pickup (Pay at Store) with atomic active-hold cap, tap-to-open push notification routing, one-tap Near Me GPS in PlaceSearch, verified Storefront sheet & Followed Shops hub, live Upcoming Pickups queue & time preset chips, live batch price markdown/pickup extension, in-app Turnstile shop verification, moderated product photo uploads (`expo-image-picker` + R2/D1 fallback + `/operator` preview), and full EN/HI/MR translations.
