CREATE TABLE merchant_billing_portals (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  shop_id TEXT NOT NULL REFERENCES shops(id),
  owner_user_id TEXT NOT NULL,
  owner_email TEXT NOT NULL DEFAULT '',
  return_url TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX merchant_billing_portals_shop ON merchant_billing_portals(shop_id, created_at);
