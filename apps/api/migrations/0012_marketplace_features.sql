-- 1. Surprise bags & separate pickup window (pickup_from -> pickup_until vs expiry date_at)
ALTER TABLE batches ADD COLUMN listing_kind TEXT NOT NULL DEFAULT 'item'
  CHECK(listing_kind IN ('item','surprise_bag'));
ALTER TABLE batches ADD COLUMN pickup_from INTEGER
  CHECK(pickup_from IS NULL OR pickup_from < pickup_until);

-- 2. Shop follow & instant drop alert preferences
ALTER TABLE notification_preferences ADD COLUMN drop_alerts INTEGER NOT NULL DEFAULT 1
  CHECK(drop_alerts IN (0,1));

CREATE TABLE shop_follows (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  latitude REAL CHECK(latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude REAL CHECK(longitude IS NULL OR longitude BETWEEN -180 AND 180),
  radius_km REAL CHECK(radius_km IS NULL OR (radius_km > 0 AND radius_km <= 100)),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, shop_id)
);
CREATE INDEX shop_follows_shop ON shop_follows(shop_id, created_at);

CREATE TABLE shop_drop_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  push_state TEXT NOT NULL DEFAULT 'pending' CHECK(push_state IN ('pending','submitted','failed','skipped')),
  push_lease_until INTEGER NOT NULL DEFAULT 0,
  push_attempts INTEGER NOT NULL DEFAULT 0,
  UNIQUE(user_id, batch_id)
);
CREATE INDEX shop_drop_alerts_pending ON shop_drop_alerts(push_state, push_lease_until, id);

CREATE TABLE shop_drop_deliveries (
  alert_id INTEGER NOT NULL REFERENCES shop_drop_alerts(id) ON DELETE CASCADE,
  token TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','submitted','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (alert_id, token)
);

-- 3. Enqueue instant drop alerts for followers when a discounted batch is approved
CREATE TRIGGER queue_shop_drop_alerts AFTER UPDATE OF moderation_status ON batches
WHEN OLD.moderation_status='pending' AND NEW.moderation_status='approved'
  AND NEW.suspended=0 AND NEW.price_paise < NEW.original_paise
BEGIN
  INSERT INTO shop_drop_alerts(user_id,shop_id,batch_id,created_at)
  SELECT f.user_id, NEW.shop_id, NEW.id, CAST(unixepoch('subsec')*1000 AS INTEGER)
  FROM shop_follows f
  JOIN shops s ON s.id=f.shop_id
  WHERE f.shop_id=NEW.shop_id AND s.verified=1
    AND COALESCE((SELECT drop_alerts FROM notification_preferences WHERE user_id=f.user_id),1)=1
  ON CONFLICT(user_id, batch_id) DO NOTHING;
END;

-- 4. Clean up shop_follows when a user deletes their account
DROP TRIGGER auth_account_cleanup;
CREATE TRIGGER auth_account_cleanup AFTER DELETE ON auth_user BEGIN
  UPDATE orders SET status='cancelled' WHERE user_id='auth_'||OLD.id AND status='reserved';
  DELETE FROM notifications WHERE user_id='auth_'||OLD.id;
  DELETE FROM notification_preferences WHERE user_id='auth_'||OLD.id;
  DELETE FROM push_devices WHERE user_id='auth_'||OLD.id;
  DELETE FROM customer_reports WHERE user_id='auth_'||OLD.id;
  DELETE FROM shop_follows WHERE user_id='auth_'||OLD.id;

  UPDATE batches SET suspended=1
  WHERE shop_id IN (
    SELECT m.shop_id FROM merchant_memberships m
    WHERE m.user_id='auth_'||OLD.id
      AND NOT EXISTS (
        SELECT 1 FROM merchant_memberships other
        WHERE other.shop_id=m.shop_id AND other.user_id<>'auth_'||OLD.id AND other.enabled=1
      )
  );
  UPDATE orders SET status='cancelled'
  WHERE status='reserved' AND shop_id IN (
    SELECT m.shop_id FROM merchant_memberships m
    WHERE m.user_id='auth_'||OLD.id
      AND NOT EXISTS (
        SELECT 1 FROM merchant_memberships other
        WHERE other.shop_id=m.shop_id AND other.user_id<>'auth_'||OLD.id AND other.enabled=1
      )
  );
  UPDATE merchant_credentials SET revoked_at=CAST(unixepoch('subsec')*1000 AS INTEGER)
  WHERE revoked_at IS NULL AND shop_id IN (
    SELECT m.shop_id FROM merchant_memberships m
    WHERE m.user_id='auth_'||OLD.id
      AND NOT EXISTS (
        SELECT 1 FROM merchant_memberships other
        WHERE other.shop_id=m.shop_id AND other.user_id<>'auth_'||OLD.id AND other.enabled=1
      )
  );
  UPDATE shops SET verified=0
  WHERE id IN (
    SELECT m.shop_id FROM merchant_memberships m
    WHERE m.user_id='auth_'||OLD.id
      AND NOT EXISTS (
        SELECT 1 FROM merchant_memberships other
        WHERE other.shop_id=m.shop_id AND other.user_id<>'auth_'||OLD.id AND other.enabled=1
      )
  );

  DELETE FROM merchant_memberships WHERE user_id='auth_'||OLD.id;
  DELETE FROM merchant_applications WHERE user_id='auth_'||OLD.id;
END;
