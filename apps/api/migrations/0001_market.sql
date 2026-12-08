CREATE TABLE users (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE TABLE shops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  locality TEXT NOT NULL,
  latitude REAL NOT NULL CHECK(latitude BETWEEN -90 AND 90),
  longitude REAL NOT NULL CHECK(longitude BETWEEN -180 AND 180),
  verified INTEGER NOT NULL DEFAULT 0 CHECK(verified IN (0, 1))
);
CREATE INDEX shops_locality ON shops(locality, latitude, longitude);
CREATE TABLE products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  category TEXT NOT NULL,
  art TEXT NOT NULL DEFAULT 'bread'
);
CREATE TABLE batches (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id),
  shop_id TEXT NOT NULL REFERENCES shops(id),
  price_paise INTEGER NOT NULL CHECK(price_paise > 0),
  original_paise INTEGER NOT NULL CHECK(original_paise >= price_paise),
  stock INTEGER NOT NULL CHECK(stock >= 0),
  date_type TEXT NOT NULL CHECK(date_type IN ('Use by','Best before')),
  date_at INTEGER NOT NULL,
  pickup_until INTEGER NOT NULL CHECK(pickup_until <= date_at),
  suspended INTEGER NOT NULL DEFAULT 0 CHECK(suspended IN (0,1))
);
CREATE INDEX batches_shop ON batches(shop_id, suspended, pickup_until, id);
CREATE INDEX batches_product ON batches(product_id);

CREATE VIRTUAL TABLE batch_search USING fts5(batch_id UNINDEXED, name, brand, category, shop, locality);
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  shop_id TEXT NOT NULL REFERENCES shops(id),
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','collected','cancelled','expired')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK(expires_at > created_at),
  pickup_hash TEXT NOT NULL UNIQUE,
  UNIQUE(user_id, idempotency_key)
);
CREATE INDEX orders_customer ON orders(user_id, created_at DESC);
CREATE INDEX orders_expiry ON orders(status, expires_at);
CREATE TABLE order_items (
  order_id TEXT NOT NULL REFERENCES orders(id),
  batch_id TEXT NOT NULL REFERENCES batches(id),
  quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 99),
  price_paise INTEGER NOT NULL CHECK(price_paise > 0),
  original_paise INTEGER NOT NULL CHECK(original_paise >= price_paise),
  PRIMARY KEY(order_id, batch_id)
);

CREATE TRIGGER reserve_inventory BEFORE INSERT ON order_items BEGIN
  UPDATE batches SET stock=stock-NEW.quantity
    WHERE id=NEW.batch_id AND stock>=NEW.quantity AND suspended=0
      AND pickup_until >= (SELECT expires_at FROM orders WHERE id=NEW.order_id)
      AND shop_id=(SELECT shop_id FROM orders WHERE id=NEW.order_id);
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'stock_unavailable') END;
END;
CREATE TRIGGER release_inventory AFTER UPDATE OF status ON orders
WHEN OLD.status='reserved' AND NEW.status IN ('cancelled','expired') BEGIN
  UPDATE batches SET stock=stock+(
    SELECT quantity FROM order_items WHERE order_id=NEW.id AND batch_id=batches.id
  ) WHERE id IN (SELECT batch_id FROM order_items WHERE order_id=NEW.id);
END;
CREATE TRIGGER order_transition BEFORE UPDATE OF status ON orders
WHEN NOT (OLD.status='reserved' AND NEW.status IN ('collected','cancelled','expired')) BEGIN
  SELECT RAISE(ABORT,'invalid_order_transition');
END;
