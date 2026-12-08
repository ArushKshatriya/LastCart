# Local and staging deployment

The local API can run with SQLite using `npm run api:local`. It serves the same Hono app as the Worker. Its Python adapter is for local development and integration tests. It launches SQLite operations in short-lived processes and is not a production server.

## Wrangler and D1

After installing dependencies, copy `apps/api/.dev.vars.example` to `apps/api/.dev.vars`, set independent random secrets, and from the project root run:

```sh
npm run db:migrate -w @lastcart/api
npm run db:seed -w @lastcart/api
npm run api
```

The checked-in database ID is a placeholder for local development. Replace it with a staging database ID before remote use. Seed only local and dedicated demo environments. Use Wrangler secret bindings for the pickup and merchant keys. Leave the development merchant console disabled publicly until merchant authentication and authorization are in place. Rotate pickup keys with an explicit versioning strategy so previously issued reservations can finish.

Production release requires verified merchant identity, rate limits, camera and QR verification on real devices, Worker/D1 tests and review of food-safety rules. No paid services are provisioned.

## Optional platform bindings

- Set `PUBLIC_CACHE=1` in Worker variables to enable the 10-second public discovery cache.
- Bind an existing staging R2 bucket as `IMAGES` in Wrangler to enable merchant photo upload. The local SQLite runner has no R2 binding. Add an R2 lifecycle policy for abandoned upload objects before production.
- Configure `OPERATOR_KEY` as a Worker secret for issuing shop-scoped access keys after a shop has been verified. For revocation, set the matching credential's `revoked_at` in D1. Keep the shared preview merchant key out of production.
- The Wrangler rate-limit bindings are configured for session creation, checkout and merchant access. Check behaviour under representative traffic in staging.

## Accounts, onboarding and notifications

Set the Worker origin in `BETTER_AUTH_URL`, provide a strong `BETTER_AUTH_SECRET` and set `RESEND_API_KEY` and `AUTH_EMAIL_FROM` for an approved sending domain. Accounts remain disabled when these settings are missing. The merchant portal uses verified customer accounts to file an application. Operators can list pending requests with `GET /v1/operator/merchant-applications` and review with `POST /v1/operator/merchant-applications/:id/review`, `Authorization: Bearer <operator key>` and `{"decision":"approved"}` or `{"decision":"rejected"}`. Review the shop’s licence and identity before approval. Revocation requires disabling the membership in D1.

Use a MapLibre-capable development build and set `EXPO_PUBLIC_MAP_STYLE_URL` to an approved provider style. The app falls back to its illustrated map in Expo Go or without a style URL. Configure an Expo/EAS project with Android FCM credentials and iOS APNs credentials and set `EXPO_PUBLIC_EAS_PROJECT_ID`. Enable delivery with `ENABLE_PUSH=1` and set `EXPO_PUSH_ACCESS_TOKEN` if enhanced push security is enabled. The reservation cron submits opted-in pickup updates to Expo Push. An accepted ticket means Expo accepted the request. Device delivery and receipts still need staging verification.

To require Turnstile for merchant applications, set `TURNSTILE_SECRET_KEY`, `TURNSTILE_SITE_KEY` and `TURNSTILE_HOSTNAME` to the intended merchant-console host and widget credentials. The server checks the widget action and hostname before creating an application. The native location shortcut uses foreground permission, chooses among supported localities on-device and does not send device coordinates to the API.

GitHub Actions **LastCart Android APK** assembles an ARM64 preview and attaches it to the workflow run. Optional repository variables provide the Worker URL, MapLibre style and EAS project ID. Without the Worker URL the APK uses demo data. This preview uses the Expo-generated development signing configuration. Configure a production signing key and build an Android App Bundle before Play Store distribution. iOS distribution requires an Apple signing setup and a separate device build.

Account deletion requires the password. Deletion cancels open reservations, removes devices, reports, contact records and merchant memberships, and preserves pseudonymous transaction records needed for inventory and audit history.
