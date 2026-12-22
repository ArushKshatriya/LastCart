-- 1. Short 6-char pickup code hash (nullable for existing rows)
ALTER TABLE orders ADD COLUMN pickup_short_hash TEXT;
CREATE INDEX orders_short_pickup ON orders(shop_id, pickup_short_hash) WHERE status='reserved' AND pickup_short_hash IS NOT NULL;

-- 2. Track push retry attempts for dead-letter protection
ALTER TABLE notifications ADD COLUMN push_attempts INTEGER NOT NULL DEFAULT 0;

-- 3. Recreate operations triggers with sub-second timestamps so same-second push devices are never dropped
DROP TRIGGER batch_created;
DROP TRIGGER batch_suspended;
DROP TRIGGER inventory_changed;
DROP TRIGGER reservation_changed;

CREATE TRIGGER batch_created AFTER INSERT ON batches BEGIN
  INSERT INTO audit_logs(shop_id,entity_id,event,created_at)
    VALUES(NEW.shop_id,NEW.id,'batch_created',CAST(unixepoch('subsec')*1000 AS INTEGER));
END;
CREATE TRIGGER batch_suspended AFTER UPDATE OF suspended ON batches
WHEN NEW.suspended<>OLD.suspended BEGIN
  INSERT INTO audit_logs(shop_id,entity_id,event,created_at)
    VALUES(NEW.shop_id,NEW.id,'batch_suspended',CAST(unixepoch('subsec')*1000 AS INTEGER));
END;
CREATE TRIGGER inventory_changed AFTER UPDATE OF stock ON batches
WHEN NEW.stock<>OLD.stock BEGIN
  INSERT INTO audit_logs(shop_id,entity_id,event,detail,created_at)
    VALUES(NEW.shop_id,NEW.id,'stock_changed',CAST(NEW.stock-OLD.stock AS TEXT),CAST(unixepoch('subsec')*1000 AS INTEGER));
END;
CREATE TRIGGER reservation_changed AFTER UPDATE OF status ON orders BEGIN
  INSERT INTO notifications(user_id,order_id,event,created_at)
    SELECT NEW.user_id,NEW.id,NEW.status,CAST(unixepoch('subsec')*1000 AS INTEGER)
    WHERE COALESCE((SELECT pickup_updates FROM notification_preferences WHERE user_id=NEW.user_id),1)=1;
  INSERT INTO audit_logs(shop_id,entity_id,event,created_at)
    VALUES(NEW.shop_id,NEW.id,NEW.status,CAST(unixepoch('subsec')*1000 AS INTEGER));
END;

-- 4. Harden anti-griefing report moderation trigger:
--    - unsafe_product: 2 distinct verified accounts hide batch + cancel active pickups immediately.
--    - Other reasons: require 3 distinct verified accounts, OR 2 verified accounts where at least 1
--      has an order for that batch. Only cancel active reservations for unsafe_product or >=3 reports.
DROP TRIGGER hide_repeatedly_reported_batch;
CREATE TRIGGER hide_repeatedly_reported_batch AFTER INSERT ON customer_reports
WHEN substr(NEW.user_id,1,5)='auth_'
  AND EXISTS(SELECT 1 FROM batches WHERE id=NEW.batch_id AND suspended=0 AND moderation_status='approved')
  AND (
    (NEW.reason='unsafe_product' AND (
      SELECT count(*) FROM customer_reports WHERE batch_id=NEW.batch_id AND reason='unsafe_product' AND substr(user_id,1,5)='auth_'
    )>=2)
    OR (NEW.reason<>'unsafe_product' AND (
      (SELECT count(*) FROM customer_reports WHERE batch_id=NEW.batch_id AND reason=NEW.reason AND substr(user_id,1,5)='auth_')>=3
      OR (
        (SELECT count(*) FROM customer_reports WHERE batch_id=NEW.batch_id AND reason=NEW.reason AND substr(user_id,1,5)='auth_')>=2
        AND EXISTS (
          SELECT 1 FROM customer_reports r
          JOIN orders o ON o.user_id=r.user_id
          JOIN order_items oi ON oi.order_id=o.id AND oi.batch_id=r.batch_id
          WHERE r.batch_id=NEW.batch_id AND r.reason=NEW.reason AND substr(r.user_id,1,5)='auth_'
        )
      )
    ))
  )
BEGIN
  INSERT INTO moderation_alerts(batch_id,reason,notes,created_at)
  SELECT NEW.batch_id,NEW.reason,coalesce(group_concat(target || ': ' || details,char(10)),''),NEW.created_at
  FROM customer_reports WHERE batch_id=NEW.batch_id AND reason=NEW.reason AND substr(user_id,1,5)='auth_'
  ON CONFLICT(batch_id) DO NOTHING;
  UPDATE batches SET suspended=1 WHERE id=NEW.batch_id;
  UPDATE orders SET status=CASE WHEN expires_at<=NEW.created_at THEN 'expired' ELSE 'cancelled' END
  WHERE status='reserved'
    AND (NEW.reason='unsafe_product' OR (
      SELECT count(*) FROM customer_reports WHERE batch_id=NEW.batch_id AND reason=NEW.reason AND substr(user_id,1,5)='auth_'
    )>=3)
    AND id IN (SELECT order_id FROM order_items WHERE batch_id=NEW.batch_id);
END;

-- 5. Keep batch_search clean when batches are rejected
CREATE TRIGGER batch_search_cleanup AFTER UPDATE OF moderation_status ON batches
WHEN NEW.moderation_status='rejected' AND OLD.moderation_status<>'rejected'
BEGIN
  DELETE FROM batch_search WHERE batch_id=NEW.id;
END;
