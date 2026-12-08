# Roadmap

- [x] Keep the canonical HTML reference byte-for-byte intact, including artwork and both hero campaigns.
- [x] Build the native Expo customer experience with campaign carousel, catalogue, search, filters, illustrated radar, product sheets, saved items and persistent cart.
- [x] Implement Hono/Zod API, SQL migrations and local inventory seed. Add indexed availability, FTS5, distance filtering and cursor paging.
- [x] Connect discovery, shop-level reservations, pickup history, cancellation and QR display to the native app in source.
- [x] Implement local guest session authorization, atomic stock reservations, idempotency, expiry, cancellation and single-use pickup redemption.
- [x] Implement the merchant console for listing batches, stock adjustments, suspensions and pickup redemption.
- [x] Verify HTTP-handler integration against SQLite including concurrent contention, authorization, replay and recall.
- [ ] Install all dependencies, generate a lockfile, and verify Metro, native builds, QR rendering and camera scanning on devices.
- [ ] Verify migrations and concurrency in Wrangler/D1. Move ordinary database queries to Drizzle when dependency resolution is available and keep critical atomic SQL explicit.
- [x] Add operator-issued verified-shop access keys, rate limit bindings, audit events, in-app pickup notification preferences and listing reports.
- [x] Add Better Auth email verification and password reset, shop applications and operator approval, and per-shop merchant membership.
- [ ] Verify real email delivery and merchant onboarding on staging. Configure Turnstile for public web abuse protection.
- [x] Add optional R2 image upload and serving, geographic discovery caching and Worker observability configuration.
- [x] Add MapLibre for configured native builds and opted-in Expo Push delivery backed by FCM/APNs.
- [ ] Configure licensed map tiles, verified email, R2, caching and push credentials in staging. Test on devices.
- [x] Add CI workflow for tests and Android bundling.
- [x] Add a k6 staging discovery scenario and Wrangler migration checks in CI.
- [ ] Verify the latest CI run, test physical devices, load-test from Mumbai/Thane and stage production deployment.
