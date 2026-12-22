-- Add created_at on batches for 'newest' (Freshly Dropped) feed sorting
ALTER TABLE batches ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0;
CREATE INDEX batches_newest ON batches(shop_id, suspended, moderation_status, created_at DESC, id);
