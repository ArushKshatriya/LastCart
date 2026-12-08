# Implemented API

| Route | Authorization | Purpose |
| --- | --- | --- |
| GET /health | Public | Health response |
| GET /v1/deals | Public | Browse active local batches with search and cursor filters |
| POST /v1/sessions/guest | Public | Create a time-limited guest session |
| GET /v1/reservations | Guest session | Recent reservation history |
| POST /v1/reservations | Guest session | Reserve batches from one shop using an idempotency key |
| GET /v1/reservations/:id | Owner | Reservation status and active pickup code |
| POST /v1/reservations/:id/cancel | Owner | Cancel a reservation and release stock |
| GET /merchant | Public shell | Merchant console, with authenticated actions |
| GET/POST /v1/merchant/batches | Shop key | List or publish inventory for the configured shop |
| PATCH /v1/merchant/batches/:id | Shop key | Apply a signed stock delta |
| POST /v1/merchant/batches/:id/suspend | Shop key | Suspend a batch and cancel affected reservations |
| POST /v1/merchant/pickups/redeem | Shop key | Atomically consume a pickup credential |

`GET /v1/deals` requires `locality` and accepts `q`, `category`, `sort`, `radius`, `minDiscount`, `limit` and `cursor`. Present a returned cursor unchanged with the same filters. Reservation requests accept `{shopId,items:[{batchId,quantity}]}` and require `Idempotency-Key`. The cost and pickup deadline come from the server. Money is integer paise and timestamps are epoch milliseconds.
