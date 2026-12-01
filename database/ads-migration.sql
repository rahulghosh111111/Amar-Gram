-- =============================================================
--  Product ads: sellers pay to show a product at the top
--  Applied once by `npm run setup-db`.
--
--  A seller picks one of their live products, offers a monthly price
--  (at least AD_MIN_MONTHLY_RATE, default ₹70) for 1–12 months and pays by
--  UPI, entering the transaction reference. An admin checks the payment and
--  approves: the ad then runs from that moment for the chosen months.
--  Active ads appear in the home page slides and at the top of product
--  lists; the highest monthly price comes first.
-- =============================================================

CREATE TABLE IF NOT EXISTS product_ads (
  id           SERIAL        PRIMARY KEY,
  seller_id    INT           NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  cactus_id    INT           NOT NULL REFERENCES cactus(id)  ON DELETE CASCADE,
  monthly_bid  NUMERIC(10,2) NOT NULL CHECK (monthly_bid > 0),
  months       SMALLINT      NOT NULL CHECK (months BETWEEN 1 AND 12),
  amount       NUMERIC(12,2) NOT NULL CHECK (amount >= 0),          -- monthly_bid × months
  headline     VARCHAR(80),                                          -- text on the slide
  payment_ref  VARCHAR(100)  NOT NULL,                               -- UPI / bank transaction reference
  status       VARCHAR(20)   NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'active', 'rejected', 'cancelled')),
  review_note  TEXT,                                                 -- reason when rejected
  starts_at    TIMESTAMPTZ,
  ends_at      TIMESTAMPTZ,                                          -- active ads past this are expired
  paid_at      TIMESTAMPTZ,                                          -- when the admin confirmed the payment
  reviewed_by  UUID          REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_product_ads_live   ON product_ads (cactus_id, monthly_bid DESC) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_product_ads_seller ON product_ads (seller_id);
CREATE INDEX IF NOT EXISTS idx_product_ads_status ON product_ads (status);
