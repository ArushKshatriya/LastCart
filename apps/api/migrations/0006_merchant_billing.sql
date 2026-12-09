ALTER TABLE batches ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'approved'
  CHECK (moderation_status IN ('pending','approved','rejected'));
ALTER TABLE merchant_applications ADD COLUMN terms_version TEXT;
CREATE TABLE merchant_entitlements (
  reference TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id),
  plan TEXT NOT NULL CHECK(plan IN ('monthly','yearly','item')),
  expires_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX merchant_entitlements_shop ON merchant_entitlements(shop_id, plan, expires_at);
CREATE TABLE merchant_listing_usage (
  batch_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('free','subscription','item')),
  entitlement_ref TEXT UNIQUE REFERENCES merchant_entitlements(reference)
);
CREATE INDEX merchant_listing_usage_owner ON merchant_listing_usage(owner_id, kind);

CREATE TRIGGER merchant_charge_listing AFTER INSERT ON batches
WHEN NEW.moderation_status = 'pending'
BEGIN
  INSERT INTO merchant_listing_usage(batch_id, owner_id, kind, entitlement_ref)
  SELECT NEW.id, owner_id,
    CASE WHEN free_used < 3 THEN 'free' WHEN subscription_active THEN 'subscription' ELSE 'item' END,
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

-- Existing pending registrations get the same direct access as new shops.
UPDATE shops SET verified=1
WHERE (latitude<>0 OR longitude<>0) AND id IN (
  SELECT shop_id FROM merchant_applications WHERE status='pending'
);
INSERT INTO merchant_memberships(user_id,shop_id)
SELECT user_id,shop_id FROM merchant_applications WHERE status='pending'
ON CONFLICT(user_id,shop_id) DO NOTHING;
UPDATE merchant_applications SET status='approved' WHERE status='pending';

CREATE TRIGGER merchant_return_rejected_credit AFTER UPDATE OF moderation_status ON batches
WHEN OLD.moderation_status = 'pending' AND NEW.moderation_status = 'rejected'
BEGIN
  DELETE FROM merchant_listing_usage WHERE batch_id=NEW.id;
END;
