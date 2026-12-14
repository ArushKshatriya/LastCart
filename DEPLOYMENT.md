# Local and staging deployment

The local API can run with SQLite using `npm run api:local`. It serves the same Hono app as the Worker. Its Python adapter is for local development and integration tests. It launches SQLite operations in short-lived processes and is not a production server.

## Wrangler and D1

After installing dependencies, copy `apps/api/.dev.vars.example` to `apps/api/.dev.vars`, set independent random secrets, and from the project root run:

```sh
npm run db:migrate -w @lastcart/api
npm run db:seed -w @lastcart/api
npm run api
```

The Worker's `DB` binding points to `lastcart-staging` for remote use. From the project root, sign in to the Cloudflare account that owns the database and apply the staging migrations:

```sh
npx wrangler login
npx wrangler d1 migrations apply DB --remote --config apps/api/wrangler.toml
npx wrangler deploy --config apps/api/wrangler.toml
```

Check `/v1/deals` at the deployed Worker URL to verify that the Worker can query D1, then verify the mobile app reaches that origin. Seed only local and dedicated demo environments. Use Wrangler secret bindings for the pickup and merchant keys. Leave the development merchant console disabled publicly until merchant authentication and authorization are in place. Rotate pickup keys with an explicit versioning strategy so previously issued reservations can finish.

Production release requires verified merchant identity, rate limits, camera and QR verification on real devices, Worker/D1 tests and review of food-safety rules. No paid services are provisioned.

## Optional platform bindings

- Set `PUBLIC_CACHE=1` in Worker variables to enable the 10-second public discovery cache.
- Bind an existing staging R2 bucket as `IMAGES` in Wrangler to enable merchant photo upload. The local SQLite runner has no R2 binding. Add an R2 lifecycle policy for abandoned upload objects before production.
- Configure `OPERATOR_KEY` as a Worker secret for issuing shop-scoped access keys after a shop has been verified. For revocation, set the matching credential's `revoked_at` in D1. Keep the shared preview merchant key out of production.
- The Wrangler rate-limit bindings are configured for session creation, checkout and merchant access. Check behaviour under representative traffic in staging.

## Accounts, onboarding and notifications

Set the Worker origin in `BETTER_AUTH_URL`, provide a strong `BETTER_AUTH_SECRET` and set `RESEND_API_KEY` and `AUTH_EMAIL_FROM` for a verified Resend sending domain. Verification and reset emails go to the account email address. Accounts remain disabled when these settings are missing. The merchant portal uses verified customer accounts to register shops directly. An address that cannot be geocoded must be matched before that shop can publish listings. Set the Worker variable `GEOCODER_URL` to an approved Photon instance if needed. Revocation requires disabling the membership in D1.

For email verification and password resets without a custom domain, verify a sender email in Brevo, add `BREVO_API_KEY` as a Worker secret, and set `BREVO_SENDER_EMAIL` to that verified email. Brevo takes precedence for account emails when both settings are present. Listing report alerts continue using their existing Resend configuration.

To use Firebase Authentication for account emails, enable Email/Password in the Firebase project and set `FIREBASE_WEB_API_KEY` on the Worker to the Firebase Web app API key. Firebase takes precedence over the transactional email settings for account signup and password reset. Verification resend requires the account password. A verified Firebase account receives a LastCart session valid for one hour. Existing Google sign-in uses its current OAuth configuration. Use the Firebase console to configure the verification and reset templates.

Radar uses MapLibre GL JS and the OpenFreeMap Positron street basemap in the mobile WebView. Deploy the Worker to enable `POST /v1/shops/nearby` and shop-specific deals. Shop pins use the coordinates entered during merchant setup. Configure an Expo/EAS project with Android FCM credentials and iOS APNs credentials and set `EXPO_PUBLIC_EAS_PROJECT_ID`. Enable delivery with `ENABLE_PUSH=1` and set `EXPO_PUSH_ACCESS_TOKEN` if enhanced push security is enabled. The reservation cron submits opted-in pickup updates to Expo Push. An accepted ticket means Expo accepted the request. Device delivery and receipts still need staging verification.

To require Turnstile for merchant applications, set `TURNSTILE_SECRET_KEY`, `TURNSTILE_SITE_KEY` and `TURNSTILE_HOSTNAME` to the intended merchant-console host and widget credentials. The server checks the widget action and hostname before creating an application. The native location shortcut uses foreground permission, chooses among supported localities on-device and does not send device coordinates to the API.

GitHub Actions **LastCart Android APK** assembles an ARM64 preview and attaches it to the workflow run. Optional repository variables provide the Worker URL and EAS project ID. Without the Worker URL the APK uses demo data. This preview uses the Expo-generated development signing configuration. Configure a production signing key and build an Android App Bundle before Play Store distribution. iOS distribution requires an Apple signing setup and a separate device build.

Account deletion requires the password. Deletion cancels open reservations, removes devices, reports, contact records and merchant memberships, and preserves pseudonymous transaction records needed for inventory and audit history.

## Role-first sign-in and Google OAuth

Visitors choose Customer or Shopkeeper before authenticating. Customers can browse as guests. Shopkeepers register a shop directly and submit individual listings for review. A role selection does not grant merchant permissions.

Mobile builds default to the deployed LastCart HTTPS Worker. Set `EXPO_PUBLIC_API_URL` to override it. HTTP overrides for local Workers are accepted in development builds only. For email registration and resets, configure the Better Auth and Resend settings above. For Google, create a Google OAuth **Web application** client and register `https://YOUR_API_HOST/api/auth/callback/google` as its exact authorized redirect URI. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the Worker, with `BETTER_AUTH_URL` set to the HTTPS API origin. Google credentials must remain on the server. Accounts that already exist under another sign-in method keep that method.

The merchant portal supports Google directly in the browser. Native Google uses the `lastcart://` callback registered by an installed LastCart development or release build. Expo Go can show the entry screens and test guest browsing, or email auth with a configured backend. It cannot use the custom native callback used by this app.

Street search uses Photon and OpenStreetMap address data. Set `EXPO_PUBLIC_GEOCODER_URL` to an approved Photon instance for sustained traffic. Deploy the Worker to enable coordinate-based Explore results through `POST /v1/deals/nearby`.


## Direct shop registration and listing review

Signed-in merchants can create their own shops. A shop without a matched address can access Billing and retry the lookup. The public customer catalog only includes mapped shops with approved listings.

The operator can list queued submissions with `GET /v1/operator/listing-review` and approve or reject a submission with `POST /v1/operator/listing-review/:id`, using the existing operator bearer key and a JSON `decision` of `approved` or `rejected`. Existing published batches retain their state. New photo uploads are disabled until there is a review step for images.

Billing has no connected checkout. The account’s first three submissions use free credits. Rejected submissions return the credit. After verifying a payment independently, an operator can record a grant through `POST /v1/operator/merchant-billing/grant` with `shopId`, `plan` (`monthly`, `yearly`, or `item`), and a unique `reference` for the payment. A reused reference cannot grant extra access. Apply D1 migrations before deploying this version. Review the marketplace terms for your business before launch.


## Listing reports and alerts

Set `REPORT_ALERT_EMAIL` as a Worker secret. Configure `RESEND_API_KEY` and a verified `AUTH_EMAIL_FROM` sender. The scheduled Worker sends queued alerts and retries failed deliveries. Two verified shopper accounts reporting the same reason on the same listing automatically hide it. Duplicate reports from the same account do not count again. The selected target identifies whether the issue was with the item or the shopkeeper. A report does not suspend the entire shop.
