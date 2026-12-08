ALTER TABLE batches ADD COLUMN image_key TEXT;

CREATE TABLE merchant_credentials (
  key_hash TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id),
  label TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX merchant_credentials_shop ON merchant_credentials(shop_id, revoked_at);
CREATE TABLE notification_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  pickup_updates INTEGER NOT NULL DEFAULT 1 CHECK(pickup_updates IN (0,1))
);
CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  event TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(order_id,event)
);
CREATE INDEX notifications_customer ON notifications(user_id,id DESC);
CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id TEXT NOT NULL REFERENCES shops(id),
  entity_id TEXT NOT NULL,
  event TEXT NOT NULL,
  detail TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX audit_shop ON audit_logs(shop_id,id DESC);
CREATE TABLE customer_reports (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  batch_id TEXT NOT NULL REFERENCES batches(id),
  reason TEXT NOT NULL CHECK(reason IN ('date_mismatch','unsafe_product','listing_inaccurate','other')),
  details TEXT NOT NULL CHECK(length(details)<=500),
  created_at INTEGER NOT NULL,
  UNIQUE(user_id,batch_id,reason)
);

CREATE TRIGGER batch_created AFTER INSERT ON batches BEGIN
  INSERT INTO audit_logs(shop_id,entity_id,event,created_at)
    VALUES(NEW.shop_id,NEW.id,'batch_created',unixepoch()*1000);
END;
CREATE TRIGGER batch_suspended AFTER UPDATE OF suspended ON batches
WHEN NEW.suspended<>OLD.suspended BEGIN
  INSERT INTO audit_logs(shop_id,entity_id,event,created_at)
    VALUES(NEW.shop_id,NEW.id,'batch_suspended',unixepoch()*1000);
END;
CREATE TRIGGER inventory_changed AFTER UPDATE OF stock ON batches
WHEN NEW.stock<>OLD.stock BEGIN
  INSERT INTO audit_logs(shop_id,entity_id,event,detail,created_at)
    VALUES(NEW.shop_id,NEW.id,'stock_changed',CAST(NEW.stock-OLD.stock AS TEXT),unixepoch()*1000);
END;
CREATE TRIGGER reservation_created AFTER INSERT ON orders BEGIN
  INSERT INTO notifications(user_id,order_id,event,created_at)
    SELECT NEW.user_id,NEW.id,'reserved',NEW.created_at
    WHERE COALESCE((SELECT pickup_updates FROM notification_preferences WHERE user_id=NEW.user_id),1)=1;
  INSERT INTO audit_logs(shop_id,entity_id,event,created_at)
    VALUES(NEW.shop_id,NEW.id,'reserved',NEW.created_at);
END;
CREATE TRIGGER reservation_changed AFTER UPDATE OF status ON orders BEGIN
  INSERT INTO notifications(user_id,order_id,event,created_at)
    SELECT NEW.user_id,NEW.id,NEW.status,unixepoch()*1000
    WHERE COALESCE((SELECT pickup_updates FROM notification_preferences WHERE user_id=NEW.user_id),1)=1;
  INSERT INTO audit_logs(shop_id,entity_id,event,created_at)
    VALUES(NEW.shop_id,NEW.id,NEW.status,unixepoch()*1000);
END;
