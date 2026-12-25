CREATE TABLE merchant_checkout_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  shop_id TEXT NOT NULL REFERENCES shops(id),
  owner_user_id TEXT NOT NULL,
  owner_email TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL CHECK(plan IN ('monthly','yearly','item')),
  amount_paise INTEGER NOT NULL,
  duration_days INTEGER,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','expired','failed')),
  gateway TEXT NOT NULL DEFAULT 'none',
  gateway_order_id TEXT UNIQUE,
  gateway_payment_id TEXT UNIQUE,
  granted_expires_at INTEGER,
  return_url TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  paid_at INTEGER
);
CREATE INDEX merchant_checkout_shop ON merchant_checkout_sessions(shop_id, status, created_at);
