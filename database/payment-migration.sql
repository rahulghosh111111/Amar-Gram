-- payment-migration.sql
-- Adds payment verification (used for Google Pay / UPI orders that an admin
-- approves or rejects in the Admin Dashboard). Run after orders-migration.sql:
--   psql -U postgres -d cactusmart -f database/payment-migration.sql
-- Safe to run more than once.

-- Existing orders were all treated as paid, so that is the default.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status VARCHAR(30) NOT NULL DEFAULT 'paid';
                                         -- paid | pending_verification | rejected
ALTER TABLE orders ADD COLUMN IF NOT EXISTS transaction_id VARCHAR(100);   -- UPI reference (UTR)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS rejection_note TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders(payment_status);

-- Who approved/rejected what, and when
CREATE TABLE IF NOT EXISTS payment_audit (
    id         SERIAL       PRIMARY KEY,
    order_id   INTEGER      NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    admin_id   UUID         REFERENCES users(id) ON DELETE SET NULL,
    action     VARCHAR(20)  NOT NULL CHECK (action IN ('approved', 'rejected')),
    note       TEXT,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_audit_order ON payment_audit(order_id);
