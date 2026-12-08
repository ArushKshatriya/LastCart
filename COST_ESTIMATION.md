# Cloudflare planning estimate

USD per 30-day month, based on public pricing reviewed December 8, 2026. Model each active customer as 12 Worker requests/day at 4 ms CPU on average, 120 D1 rows read/day after public caching, 0.9 D1 rows written/day averaged across browsing and fulfilment, and 12 displayed images/day with a 75% image cache hit rate. Assume 0.02 Class A R2 operations per user per day, up to 4 GB D1 storage, and 2/4/6/10/20 GB of R2 storage across the five scenarios. Traffic is concentrated in the Mumbai metro and may be bursty around drops. Estimates do not measure throughput.

| DAU | Worker req/day | D1 reads/day | D1 writes/day | R2 origin reads/mo | Est. cost/mo |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 | 12,000 | 120,000 | 900 | 90,000 | $0 |
| 5,000 | 60,000 | 600,000 | 4,500 | 450,000 | $0 |
| 10,000 | 120,000 | 1,200,000 | 9,000 | 900,000 | $5 |
| 50,000 | 600,000 | 6,000,000 | 45,000 | 4,500,000 | $8.24 |
| 100,000 | 1,200,000 | 12,000,000 | 90,000 | 9,000,000 | $15.23 |

Workers Free allows 100,000 requests/day and 10 ms CPU per invocation. Paid starts at $5/month with 10 million requests and 30 million CPU ms included. Additional capacity costs $0.30/million requests and $0.02/million CPU ms. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)

D1 Free includes 5 million rows read/day, 100,000 written/day and 5 GB of total storage. The Paid model includes 25 billion rows read, 50 million written and 5 GB of storage per month. Index maintenance can increase writes. [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)

R2 Standard includes 10 GB-month, 1 million Class A operations and 10 million Class B operations monthly. In the estimated 100,000 DAU scenario, 10 GB-month above the allowance adds $0.15. [R2 pricing](https://developers.cloudflare.com/r2/pricing/)

The estimates exclude tax, tile hosting, email/SMS, video, store fees and optional services. Monitor daily quota usage at 70% and 90%, plus peak-minute CPU, D1 scanning and cache misses. Validate assumptions with staging load and trigger a billing review when trends predict quota exhaustion.
