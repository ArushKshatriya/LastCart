ALTER TABLE merchant_checkout_sessions ADD COLUMN gateway_subscription_id TEXT;
CREATE UNIQUE INDEX merchant_checkout_sub ON merchant_checkout_sessions(gateway_subscription_id) WHERE gateway_subscription_id IS NOT NULL;
CREATE TABLE merchant_subscriptions (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id),
  owner_user_id TEXT NOT NULL,
  plan TEXT NOT NULL CHECK(plan IN ('monthly','yearly')),
  status TEXT NOT NULL DEFAULT 'created',
  current_start INTEGER,
  current_end INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX merchant_subscriptions_shop ON merchant_subscriptions(shop_id, status, updated_at);
