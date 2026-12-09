# LastCart

LastCart is a pickup-first marketplace for surplus and near-expiry food in Thane, Mumbai and Navi Mumbai. This MVP includes a native Expo customer client, a Hono Worker API, a D1 migration and a browser merchant console.

## Run locally

Use Node 22.13 or newer on the Node 22 LTS line, npm and Python 3. The mobile app uses Expo SDK 58. From the project root:

```sh
npm install
npm test
export PICKUP_SECRET="$(openssl rand -hex 32)"
export MERCHANT_KEY="$(openssl rand -hex 24)"
npm run api:local
```

Keep the same pickup secret across restarts for existing reservations. The local API uses SQLite, loads seeded inventory on first start and listens at http://localhost:8787. Visit http://localhost:8787/merchant and use the merchant key from your shell. The default merchant shop is The Bakehouse in Thane West. Scan a customer pickup QR on a browser with BarcodeDetector and camera support, or enter the code manually.

For the native client, open a second terminal:

```sh
cd apps/mobile
printf 'EXPO_PUBLIC_API_URL=http://127.0.0.1:8787\n' > .env.local
npx expo install --check
npx expo start
```

Use `http://10.0.2.2:8787` for the Android emulator. For a physical device on a trusted LAN, set `LASTCART_LOCAL_HOST=0.0.0.0` for the local API and use the workstation LAN IP in the app. Without the API URL, the app opens its offline demo. Retain the native client dependencies by committing the lockfile after the first successful install.

## Exercise the flow

1. Pick Thane West, search for Sourdough loaf and add it to cart.
2. Reserve that shop’s cart, inspect the total and pickup deadline, and open the QR from the pickup sheet or history.
3. Open the merchant console, check stock and redeem the code. A second redemption should fail.
4. Make another reservation and cancel it or suspend that batch from the merchant console. Verify that checkout history updates and reserved stock is released.

`npm test` runs the original reference checksum, client domain tests and HTTP-handler integration tests against SQLite. The Expo binary and Wrangler D1 runtime still need verification on an environment with npm registry access. [Roadmap](ROADMAP.md) · [Deployment](DEPLOYMENT.md)
