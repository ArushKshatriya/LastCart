CREATE TABLE direct_upi_requests (
  id TEXT PRIMARY KEY,
  checkout_session_id TEXT NOT NULL UNIQUE REFERENCES merchant_checkout_sessions(id),
  shop_id TEXT NOT NULL REFERENCES shops(id),
  owner_user_id TEXT NOT NULL,
  owner_email TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL CHECK(plan IN ('monthly','yearly','item')),
  amount_paise INTEGER NOT NULL,
  upi_vpa TEXT NOT NULL,
  utr TEXT NOT NULL UNIQUE,
  note_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','approved','rejected')),
  submitted_at INTEGER NOT NULL,
  reviewed_at INTEGER
);
CREATE INDEX direct_upi_requests_status ON direct_upi_requests(status, submitted_at);
CREATE INDEX direct_upi_requests_shop ON direct_upi_requests(shop_id, submitted_at DESC);
