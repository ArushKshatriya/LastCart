ALTER TABLE batches ADD COLUMN happy_hour_enabled INTEGER NOT NULL DEFAULT 0 CHECK(happy_hour_enabled IN (0,1));
ALTER TABLE batches ADD COLUMN happy_hour_extra_pct INTEGER NOT NULL DEFAULT 15 CHECK(happy_hour_extra_pct >= 10 AND happy_hour_extra_pct <= 50);
ALTER TABLE batches ADD COLUMN happy_hour_original_paise INTEGER;
ALTER TABLE batches ADD COLUMN happy_hour_triggered_at INTEGER;

CREATE TABLE craving_alerts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  keyword TEXT NOT NULL,
  keyword_norm TEXT NOT NULL,
  latitude REAL CHECK(latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude REAL CHECK(longitude IS NULL OR longitude BETWEEN -180 AND 180),
  locality TEXT NOT NULL DEFAULT 'Thane West',
  radius_km REAL NOT NULL DEFAULT 5 CHECK(radius_km > 0 AND radius_km <= 25),
  min_discount INTEGER NOT NULL DEFAULT 40 CHECK(min_discount >= 15 AND min_discount <= 95),
  created_at INTEGER NOT NULL,
  UNIQUE(user_id, keyword_norm)
);
CREATE INDEX craving_alerts_user ON craving_alerts(user_id, created_at DESC);

CREATE TABLE promo_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK(kind IN ('happy_hour','craving')),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  keyword TEXT NOT NULL DEFAULT '',
  old_price_paise INTEGER,
  new_price_paise INTEGER,
  mins_left INTEGER,
  created_at INTEGER NOT NULL,
  push_state TEXT NOT NULL DEFAULT 'pending' CHECK(push_state IN ('pending','submitted','failed','skipped')),
  push_lease_until INTEGER NOT NULL DEFAULT 0,
  push_attempts INTEGER NOT NULL DEFAULT 0,
  UNIQUE(user_id, batch_id, kind)
);
CREATE INDEX promo_alerts_pending ON promo_alerts(push_state, push_lease_until, id);

CREATE TABLE promo_alert_deliveries (
  alert_id INTEGER NOT NULL REFERENCES promo_alerts(id) ON DELETE CASCADE,
  token TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','submitted','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (alert_id, token)
);
