DROP TRIGGER auth_account_cleanup;
ALTER TABLE customer_reports RENAME TO customer_reports_legacy;
CREATE TABLE customer_reports (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  batch_id TEXT NOT NULL REFERENCES batches(id),
  reason TEXT NOT NULL,
  details TEXT NOT NULL CHECK(length(details)<=500),
  created_at INTEGER NOT NULL,
  target TEXT NOT NULL DEFAULT 'item' CHECK(target IN ('item','shopkeeper')),
  UNIQUE(user_id,batch_id,reason)
);
INSERT INTO customer_reports(id,user_id,batch_id,reason,details,created_at)
SELECT id,user_id,batch_id,reason,details,created_at FROM customer_reports_legacy;
DROP TABLE customer_reports_legacy;
CREATE INDEX customer_reports_batch_reason ON customer_reports(batch_id, reason, user_id);

CREATE TRIGGER auth_account_cleanup AFTER DELETE ON auth_user BEGIN
  UPDATE orders SET status='cancelled' WHERE user_id='auth_'||OLD.id AND status='reserved';
  DELETE FROM notifications WHERE user_id='auth_'||OLD.id;
  DELETE FROM notification_preferences WHERE user_id='auth_'||OLD.id;
  DELETE FROM push_devices WHERE user_id='auth_'||OLD.id;
  DELETE FROM customer_reports WHERE user_id='auth_'||OLD.id;
  DELETE FROM merchant_memberships WHERE user_id='auth_'||OLD.id;
  DELETE FROM merchant_applications WHERE user_id='auth_'||OLD.id;
END;

CREATE TABLE moderation_alerts (
  batch_id TEXT PRIMARY KEY REFERENCES batches(id),
  reason TEXT NOT NULL,
  notes TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  lease_until INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER
);

CREATE TRIGGER hide_repeatedly_reported_batch AFTER INSERT ON customer_reports
WHEN substr(NEW.user_id,1,5)='auth_'
  AND (SELECT count(*) FROM customer_reports WHERE batch_id=NEW.batch_id AND reason=NEW.reason AND substr(user_id,1,5)='auth_')>=2
  AND EXISTS(SELECT 1 FROM batches WHERE id=NEW.batch_id AND suspended=0 AND moderation_status='approved')
BEGIN
  INSERT INTO moderation_alerts(batch_id,reason,notes,created_at)
  SELECT NEW.batch_id,NEW.reason,coalesce(group_concat(target || ': ' || details,char(10)),''),NEW.created_at
  FROM customer_reports WHERE batch_id=NEW.batch_id AND reason=NEW.reason AND substr(user_id,1,5)='auth_'
  ON CONFLICT(batch_id) DO NOTHING;
  UPDATE batches SET suspended=1 WHERE id=NEW.batch_id;
  UPDATE orders SET status=CASE WHEN expires_at<=NEW.created_at THEN 'expired' ELSE 'cancelled' END
  WHERE status='reserved' AND id IN (SELECT order_id FROM order_items WHERE batch_id=NEW.batch_id);
END;

DROP TRIGGER merchant_charge_listing;
CREATE TRIGGER merchant_charge_listing AFTER INSERT ON batches
WHEN NEW.moderation_status = 'pending'
BEGIN
  INSERT INTO merchant_listing_usage(batch_id, owner_id, kind, entitlement_ref)
  SELECT NEW.id, owner_id,
    CASE WHEN subscription_active THEN 'subscription' WHEN free_used < 3 THEN 'free' ELSE 'item' END,
    CASE WHEN free_used >= 3 AND NOT subscription_active THEN credit END
  FROM (
    SELECT owner_id,
      (SELECT count(*) FROM merchant_listing_usage WHERE merchant_listing_usage.owner_id=owner.owner_id AND kind='free') AS free_used,
      EXISTS(SELECT 1 FROM merchant_entitlements WHERE shop_id=NEW.shop_id AND expires_at>unixepoch('now')*1000) AS subscription_active,
      (SELECT reference FROM merchant_entitlements WHERE shop_id=NEW.shop_id AND plan='item'
        AND reference NOT IN (SELECT entitlement_ref FROM merchant_listing_usage WHERE entitlement_ref IS NOT NULL)
        ORDER BY created_at,reference LIMIT 1) AS credit
    FROM (SELECT coalesce((SELECT user_id FROM merchant_applications WHERE shop_id=NEW.shop_id LIMIT 1), NEW.shop_id) AS owner_id) owner
  )
  WHERE free_used<3 OR subscription_active OR credit IS NOT NULL;
  SELECT CASE WHEN changes()=0 THEN RAISE(ABORT, 'listing_plan_required') END;
END;
