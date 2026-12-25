-- 1. Store operator-moderated batch listing photos when R2 bucket is not attached
CREATE TABLE batch_images (
  key TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL CHECK(content_type IN ('image/jpeg','image/png')),
  data BLOB NOT NULL,
  created_at INTEGER NOT NULL
);

-- 2. Atomic per-customer active pickup hold cap (max 3 unpaid reservations at once)
CREATE TRIGGER order_hold_limit BEFORE INSERT ON orders BEGIN
  SELECT CASE WHEN (
    SELECT count(*) FROM orders
    WHERE user_id=NEW.user_id AND status='reserved' AND expires_at > NEW.created_at
  ) >= 3 THEN RAISE(ABORT, 'active_hold_limit') END;
END;
