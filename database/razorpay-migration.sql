-- razorpay-migration.sql
-- Adds Razorpay online payments. Run after payment-migration.sql:
--   psql -U postgres -d cactusmart -f database/razorpay-migration.sql
-- Safe to run more than once.
--
-- orders.payment_status values after this migration:
--   awaiting_payment      Razorpay order created, customer has not paid yet
--   paid                  Razorpay confirmed the payment (or an admin approved a manual UPI payment)
--   pending_verification  manual Google Pay / UPI transfer waiting for an admin
--   rejected              manual payment rejected by an admin

ALTER TABLE orders ADD COLUMN IF NOT EXISTS razorpay_order_id   VARCHAR(64);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS razorpay_payment_id VARCHAR(64);

-- One Razorpay order per CactusMart order, and fast lookup from webhooks
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_razorpay_order_id
  ON orders(razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;

-- The store now sells in Indian rupees
ALTER TABLE orders ALTER COLUMN country SET DEFAULT 'IN';
ALTER TABLE auction ALTER COLUMN bid_increment SET DEFAULT 50.00;
