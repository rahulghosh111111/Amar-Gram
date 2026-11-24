-- cart-migration.sql
-- Run once:  psql -U postgres -d cactusmart -f cart-migration.sql

CREATE TABLE IF NOT EXISTS cart_items (
  id         SERIAL      PRIMARY KEY,
  user_id    UUID        NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
  cactus_id  INTEGER     NOT NULL REFERENCES cactus(id)  ON DELETE CASCADE,
  quantity   INTEGER     NOT NULL DEFAULT 1 CHECK (quantity > 0),
  added_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, cactus_id)
);

CREATE INDEX IF NOT EXISTS idx_cart_user   ON cart_items(user_id);
CREATE INDEX IF NOT EXISTS idx_cart_cactus ON cart_items(cactus_id);
