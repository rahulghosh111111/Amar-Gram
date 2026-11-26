-- delivery-features-migration.sql
-- Adds: Google sign-in and email OTP sign-up, out-of-stock products with
-- "Notify me" alerts, order tracking with delivery dates, delivery staff, and
-- the delivery location of each order. Safe to run more than once.

-- ── Sign-in ────────────────────────────────────────────────────────────────
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id      VARCHAR(64);
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS users_google_id_key ON users (google_id) WHERE google_id IS NOT NULL;

-- One row per sign-up waiting for its emailed code. The account itself is only
-- created once the code is confirmed. payload = { username, passwordHash }.
CREATE TABLE IF NOT EXISTS email_otps (
  id          SERIAL       PRIMARY KEY,
  email       VARCHAR(255) NOT NULL,
  purpose     VARCHAR(20)  NOT NULL DEFAULT 'register',
  code_hash   VARCHAR(128) NOT NULL,
  payload     JSONB,
  attempts    INT          NOT NULL DEFAULT 0,
  expires_at  TIMESTAMPTZ  NOT NULL,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_otps_email ON email_otps (LOWER(email), purpose);

-- ── Stock and "Notify me" ──────────────────────────────────────────────────
ALTER TABLE cactus ADD COLUMN IF NOT EXISTS in_stock BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS stock_alerts (
  id           SERIAL      PRIMARY KEY,
  cactus_id    INT         NOT NULL REFERENCES cactus(id) ON DELETE CASCADE,
  user_id      UUID        NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notified_at  TIMESTAMPTZ,              -- NULL = still waiting for the email
  UNIQUE (cactus_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_stock_alerts_waiting ON stock_alerts (cactus_id) WHERE notified_at IS NULL;

-- ── Delivery staff ─────────────────────────────────────────────────────────
-- A delivery person signs in with this email (Google, or Gmail + password)
-- and then sees the orders assigned to them.
CREATE TABLE IF NOT EXISTS delivery_people (
  id          SERIAL       PRIMARY KEY,
  name        VARCHAR(100) NOT NULL,
  email       VARCHAR(255) NOT NULL,
  phone       VARCHAR(20)  NOT NULL,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS delivery_people_email_key ON delivery_people (LOWER(email));

-- ── Orders: tracking, delivery date, delivery person, location ────────────
-- orders.status now walks through: pending → confirmed → quality_check →
-- packed → out_for_delivery (or ready_for_pickup) → delivered.
-- payment_failed is kept for rejected payments.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS estimated_delivery  DATE;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_person_id  INT REFERENCES delivery_people(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivered_at        TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_lat        DOUBLE PRECISION;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_lng        DOUBLE PRECISION;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS distance_km         NUMERIC(7,1);
CREATE INDEX IF NOT EXISTS idx_orders_delivery_person ON orders (delivery_person_id);

-- When each tracking stage was reached (shown on the customer's timeline)
CREATE TABLE IF NOT EXISTS order_tracking (
  id          SERIAL      PRIMARY KEY,
  order_id    INT         NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  stage       VARCHAR(30) NOT NULL,
  actor       VARCHAR(20) NOT NULL DEFAULT 'system',   -- system | admin | delivery
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_tracking_order ON order_tracking (order_id, created_at);

-- Orders that were already confirmed get their first timeline entry
INSERT INTO order_tracking (order_id, stage, actor, created_at)
SELECT o.id, 'confirmed', 'system', o.created_at
FROM orders o
WHERE o.status = 'confirmed'
  AND NOT EXISTS (SELECT 1 FROM order_tracking t WHERE t.order_id = o.id);
