# Performance targets

| Operation | Target p95 |
| --- | --- |
| Cached discovery | <100 ms |
| Product search | <200 ms |
| Nearby shops | <200 ms |
| Reservations | <300 ms |

These are targets. Run k6 against staging from representative Mumbai and Thane networks once an API is available. Capture cache-hit and miss latency, Worker CPU, D1 rows scanned and writes, overloads, R2 origin traffic and reservation conflict rates. Generate browse-heavy traffic, bursts at campaign launch and concurrent attempts on the last stock unit. Keep image traffic off the primary API path and measure geographical cache hit rates before sizing.

The preview uses a virtualized discovery grid and native animation. Verify the two campaigns, rapid scrolling and product-sheet animations on an Android mid-range release build and record frame timings at 60 Hz. Confirm reduced-motion settings, keyboard, navigation and VoiceOver/TalkBack.

Run the discovery workload from an authorized Mumbai/Thane runner with
`LASTCART_STAGING_URL=https://your-staging-host k6 run tests/load/discovery.js`.
The test exercises public endpoints with a ramp to 10 concurrent clients. Reservation race tests run separately against local SQLite. Run write workloads on isolated staging inventory with an approved traffic budget.

CI also runs the same-worker HTTP smoke against Wrangler's local D1 binding. It checks the auth runtime, catalogue FTS, two shoppers contending for the final stock, and concurrent redemption of the same pickup credential.
