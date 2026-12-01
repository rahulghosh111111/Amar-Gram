-- =============================================================
--  Sellers (marketplace): other shop owners sell on Amar Gram
--  Applied once by `npm run setup-db`.
--
--  How it works (the same basic model as Amazon / Flipkart marketplaces):
--    1. A signed-in customer applies on /sell with their shop, legal (PAN,
--       GSTIN, FSSAI) and bank details and accepts the seller terms.
--    2. An admin approves (or rejects with a reason) the application.
--    3. The approved seller lists products from the Seller Dashboard. Each new
--       or edited product waits for an admin's review before it is shown.
--    4. Customers pay Amar Gram. Every sold item records the seller and the
--       commission. Amar Gram delivers; the seller packs and marks items ready.
--    5. After delivery the admin pays the seller (sale minus commission) and
--       records the payout reference.
--  Products with seller_id NULL are Amar Gram's own and need no review.
-- =============================================================

CREATE TABLE IF NOT EXISTS sellers (
  id                   SERIAL        PRIMARY KEY,
  user_id              UUID          NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  status               VARCHAR(20)   NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'approved', 'rejected', 'suspended')),
  status_note          TEXT,                        -- reason shown to the seller when rejected / suspended

  -- Shop
  shop_name            VARCHAR(120)  NOT NULL,
  shop_description     TEXT,
  business_type        VARCHAR(30)   NOT NULL DEFAULT 'individual'
                        CHECK (business_type IN ('individual', 'proprietorship', 'partnership', 'company', 'farmer_group')),
  categories_note      TEXT,                        -- what they plan to sell
  sells_food           BOOLEAN       NOT NULL DEFAULT true,   -- food sellers must give an FSSAI number

  -- Contact and pickup address (shown to customers as "Sold by", as the e-commerce rules require)
  owner_name           VARCHAR(120)  NOT NULL,
  phone                VARCHAR(20)   NOT NULL,
  email                VARCHAR(255)  NOT NULL,
  address_line1        TEXT          NOT NULL,
  address_line2        TEXT,
  city                 VARCHAR(100)  NOT NULL,
  state                VARCHAR(100)  NOT NULL,
  pincode              VARCHAR(10)   NOT NULL,

  -- Legal / tax
  pan                  VARCHAR(10)   NOT NULL,
  gstin                VARCHAR(15),                 -- optional: sellers of only GST-exempt goods may not have one
  fssai_number         VARCHAR(14),                 -- needed for anyone selling food

  -- Payouts
  bank_account_name    VARCHAR(120)  NOT NULL,
  bank_account_number  VARCHAR(20)   NOT NULL,
  bank_ifsc            VARCHAR(11)   NOT NULL,
  upi_id               VARCHAR(100),

  commission_rate      NUMERIC(5,4)  NOT NULL DEFAULT 0.10 CHECK (commission_rate >= 0 AND commission_rate < 1),
  terms_accepted_at    TIMESTAMPTZ   NOT NULL,
  approved_at          TIMESTAMPTZ,
  approved_by          UUID          REFERENCES users(id) ON DELETE SET NULL,
  created_at           TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sellers_status ON sellers (status);

-- Who sells each product, and whether an admin has approved the listing
ALTER TABLE cactus ADD COLUMN IF NOT EXISTS seller_id     INT REFERENCES sellers(id) ON DELETE SET NULL;
ALTER TABLE cactus ADD COLUMN IF NOT EXISTS review_status VARCHAR(20) NOT NULL DEFAULT 'approved'
  CHECK (review_status IN ('pending', 'approved', 'rejected'));
ALTER TABLE cactus ADD COLUMN IF NOT EXISTS review_note   TEXT;
CREATE INDEX IF NOT EXISTS idx_cactus_seller ON cactus (seller_id) WHERE seller_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_cactus_review ON cactus (review_status) WHERE review_status <> 'approved';

-- Each sold item remembers its seller and commission at the time of sale
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS seller_id         INT REFERENCES sellers(id) ON DELETE SET NULL;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS commission_rate   NUMERIC(5,4);
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS commission_amount NUMERIC(10,2);
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS seller_ready_at   TIMESTAMPTZ;   -- seller packed it, ready for pickup
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS payout_id         INT;
CREATE INDEX IF NOT EXISTS idx_order_items_seller ON order_items (seller_id) WHERE seller_id IS NOT NULL;

-- Money paid out to sellers (one row per bank transfer / UPI payment)
CREATE TABLE IF NOT EXISTS seller_payouts (
  id          SERIAL        PRIMARY KEY,
  seller_id   INT           NOT NULL REFERENCES sellers(id) ON DELETE RESTRICT,
  amount      NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  reference   VARCHAR(100)  NOT NULL,                 -- bank UTR / UPI reference
  note        TEXT,
  paid_by     UUID          REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_seller_payouts_seller ON seller_payouts (seller_id);

DO $$ BEGIN
  ALTER TABLE order_items ADD CONSTRAINT order_items_payout_fk FOREIGN KEY (payout_id) REFERENCES seller_payouts(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
