-- =============================================================
--  CactusMart — Orders Schema Migration
--  Run after cactusmart-db.sql:
--    psql -U postgres -d cactusmart -f orders-migration.sql
-- =============================================================

-- ─── ORDERS ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS orders (
    id               SERIAL PRIMARY KEY,
    user_id          TEXT            NOT NULL,          -- guest or auth user id
    status           VARCHAR(30)     NOT NULL DEFAULT 'confirmed',
                                                        -- confirmed | processing | shipped | delivered | cancelled
    subtotal         NUMERIC(10,2)   NOT NULL,
    shipping         NUMERIC(10,2)   NOT NULL DEFAULT 0,
    tax              NUMERIC(10,2)   NOT NULL DEFAULT 0,
    discount_amount  NUMERIC(10,2)   NOT NULL DEFAULT 0,
    total            NUMERIC(10,2)   NOT NULL,
    payment_method   VARCHAR(30)     NOT NULL,          -- razorpay | googlepay (manual UPI). See razorpay-migration.sql
    promo_code       VARCHAR(50),

    -- Delivery address (snapshot at order time)
    first_name       VARCHAR(100)    NOT NULL,
    last_name        VARCHAR(100)    NOT NULL,
    email            VARCHAR(255)    NOT NULL,
    phone            VARCHAR(30),
    address_line1    TEXT            NOT NULL,
    address_line2    TEXT,
    city             VARCHAR(100)    NOT NULL,
    state            VARCHAR(100)    NOT NULL,
    zip              VARCHAR(20)     NOT NULL,
    country          VARCHAR(10)     NOT NULL DEFAULT 'US',

    created_at       TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id    ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status     ON orders(status);

-- ─── ORDER ITEMS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS order_items (
    id          SERIAL PRIMARY KEY,
    order_id    INTEGER         NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    cactus_id   INTEGER         NOT NULL REFERENCES cactus(id) ON DELETE RESTRICT,
    quantity    INTEGER         NOT NULL CHECK (quantity > 0),
    unit_price  NUMERIC(10,2)   NOT NULL CHECK (unit_price >= 0)
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id  ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_cactus_id ON order_items(cactus_id);

-- ─── AUTO-UPDATE updated_at TRIGGER ──────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_updated_at ON orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ─── USEFUL VIEW ─────────────────────────────────────────────
CREATE OR REPLACE VIEW v_order_summary AS
SELECT
  o.id,
  o.user_id,
  o.status,
  o.total,
  o.payment_method,
  o.created_at,
  COUNT(oi.id)              AS item_count,
  SUM(oi.quantity)          AS total_qty
FROM orders o
LEFT JOIN order_items oi ON oi.order_id = o.id
GROUP BY o.id;
