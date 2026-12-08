# Architecture

The native preview lives in `apps/mobile`. Expo Router owns navigation. Zustand and AsyncStorage hold local preview preferences, TanStack Query handles discovery reads, and Reanimated and Gesture Handler handle campaign and sheet motion. The shared workspace holds dependency-free discovery and cart calculations. Demo fixtures live with the mobile adapter and have no authority over live inventory.

SDK 55 matches the [Better Auth native integration guide](https://better-auth.com/docs/integrations/expo). NativeWind v4 uses its [documented Babel and Metro configuration](https://www.nativewind.dev/docs/getting-started/installation). The Better Auth Expo session handoff, D1/Drizzle adapter and Worker production configuration still require integration tests. MapLibre needs a native development build and a tile provider with documented production usage rights and capacity.

## MVP API and planned production paths

`apps/api` currently contains the Worker, migrations and a shop-key merchant console. A local SQLite adapter lets tests execute the same Hono routes and SQL as the Worker with a transactional batch implementation. The Expo client uses a configured API URL or local fixtures when no URL is configured.

Mobile and merchant web clients call a versioned Hono REST API on Cloudflare Workers. Organize the modular monolith by catalogue, stores, inventory, orders, pickup, identity and notifications. Zod validates boundaries, Drizzle owns schema access and D1 is the authoritative database. Cache public responses by coarse geography and canonical filters with short TTLs. R2 serves compressed product images. Cron expires reservations and suppresses ineligible listings. Use FCM for push and Turnstile for supported public web forms.

Start with one database. Keep domain modules behind a repository interface with geography available to route requests if needed. Introduce geographical shards only after query and cache improvements and sustained database contention. Evaluate PostgreSQL if cross-region transactional writes or operational complexity outweigh the advantages of D1.

Cloudflare documents that each D1 database processes queries serially. Investigate when peak reservation p95 exceeds 300 ms or D1 overloaded responses exceed 0.1% across three peak windows. Consider shard testing when profiling shows database queueing remains the limiting factor. [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
