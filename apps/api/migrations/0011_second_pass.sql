-- 1. Persist immutable original billing owner per shop so deleting a co-owner/original owner
--    never resets free-listing credit usage back to 0.
CREATE TABLE merchant_billing_owners (
  shop_id TEXT PRIMARY KEY REFERENCES shops(id),
  owner_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO merchant_billing_owners(shop_id, owner_id, created_at)
SELECT shop_id, user_id, created_at
FROM merchant_applications
WHERE id IN (
  SELECT id FROM (
    SELECT id, row_number() OVER (PARTITION BY shop_id ORDER BY created_at, id) AS rn
    FROM merchant_applications
  ) WHERE rn = 1
);

-- Update merchant_charge_listing trigger to read immutable billing owner first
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
      EXISTS(SELECT 1 FROM merchant_entitlements WHERE shop_id=NEW.shop_id AND expires_at>CAST(unixepoch('subsec')*1000 AS INTEGER)) AS subscription_active,
      (SELECT reference FROM merchant_entitlements WHERE shop_id=NEW.shop_id AND plan='item'
        AND reference NOT IN (SELECT entitlement_ref FROM merchant_listing_usage WHERE entitlement_ref IS NOT NULL)
        ORDER BY created_at,reference LIMIT 1) AS credit
    FROM (
      SELECT coalesce(
        (SELECT owner_id FROM merchant_billing_owners WHERE shop_id=NEW.shop_id),
        (SELECT user_id FROM merchant_applications WHERE shop_id=NEW.shop_id ORDER BY created_at,id LIMIT 1),
        NEW.shop_id
      ) AS owner_id
    ) owner
  )
  WHERE free_used<3 OR subscription_active OR credit IS NOT NULL;
  SELECT CASE WHEN changes()=0 THEN RAISE(ABORT, 'listing_plan_required') END;
END;

-- 2. Per-device push delivery tracking so partial MessageRateExceeded retries ONLY throttled devices
CREATE TABLE push_deliveries (
  notification_id INTEGER NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  token TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','submitted','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (notification_id, token)
);
CREATE INDEX push_deliveries_state ON push_deliveries(state, notification_id);
