import http from 'k6/http'
import { check, sleep } from 'k6'

if (!__ENV.LASTCART_STAGING_URL) throw new Error('Set LASTCART_STAGING_URL to an authorized staging instance')
const origin = __ENV.LASTCART_STAGING_URL.replace(/\/$/, '')
const locations = ['Thane%20West', 'Mumbai', 'Navi%20Mumbai']

export const options = {
  stages: [{ duration: '30s', target: 10 }, { duration: '1m', target: 10 }, { duration: '15s', target: 0 }],
  thresholds: { http_req_failed: ['rate<0.01'], 'http_req_duration{operation:browse}': ['p(95)<200'] },
}

export default function () {
  const location = locations[(__VU + __ITER) % locations.length]
  const browse = http.get(`${origin}/v1/deals?locality=${location}`, { tags: { operation: 'browse' } })
  check(browse, { 'discovery returns a page': response => response.status === 200 && Array.isArray(response.json('items')) })
  const search = http.get(`${origin}/v1/deals?locality=${location}&q=bread`, { tags: { operation: 'search' } })
  check(search, { 'search returns a page': response => response.status === 200 && Array.isArray(response.json('items')) })
  sleep(1)
}
