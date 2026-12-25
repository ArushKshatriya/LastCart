CREATE TABLE account_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  terms_version TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

DROP TRIGGER IF EXISTS auth_account_cleanup;

CREATE TRIGGER auth_account_cleanup AFTER DELETE ON auth_user BEGIN
  -- Release customer reservations and personal data
  UPDATE orders SET status='cancelled' WHERE user_id='auth_'||OLD.id AND status='reserved';
  DELETE FROM notifications WHERE user_id='auth_'||OLD.id;
  DELETE FROM notification_preferences WHERE user_id='auth_'||OLD.id;
  DELETE FROM push_devices WHERE user_id='auth_'||OLD.id;
  DELETE FROM customer_reports WHERE user_id='auth_'||OLD.id;
  DELETE FROM account_profiles WHERE user_id='auth_'||OLD.id;

  -- Suspend and revoke access for shops owned solely by this deleted account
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
