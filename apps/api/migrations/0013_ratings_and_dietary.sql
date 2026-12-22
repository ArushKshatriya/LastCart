-- 1. Verified post-pickup ratings (1 per collected order)
CREATE TABLE order_ratings (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  thumb TEXT NOT NULL CHECK(thumb IN ('up','down')),
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);
CREATE INDEX order_ratings_shop ON order_ratings(shop_id, thumb);

-- 2. Dietary & allergen chips on batches
ALTER TABLE batches ADD COLUMN dietary_tags TEXT NOT NULL DEFAULT '[]';
