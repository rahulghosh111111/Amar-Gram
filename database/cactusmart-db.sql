-- =============================================================
--  Pushpayan Nursery: PostgreSQL schema + demo data
--  Applied first by `npm run setup-db` (the file keeps its original name
--  because setup-db records applied files by name).
--  The product table is still called "cactus" inside the database; the
--  website and app call them products.
-- =============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ─── CATEGORIES ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS categories (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(100) NOT NULL UNIQUE,
    description TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO categories (name, description) VALUES
  ('Flowering & Ornamental Plants', 'Seasonal flowers, roses, hibiscus, marigolds and decorative outdoor foliage.'),
  ('Fruit & Timber Saplings',       'Grafted fruit trees (mango, guava, lemon and more) and shade/forestry saplings for farms and home gardens.'),
  ('Indoor & Air-Purifying Plants', 'Low-maintenance houseplants, succulents and tabletop plants.'),
  ('Pots & Planters',               'Plastic, ceramic and clay pots in various sizes.'),
  ('Gardening Supplies',            'Potting soil mixes, organic manure and vermicompost, fertilisers and basic gardening tools.');

-- ─── PRODUCTS (table name "cactus" kept from the original project) ───
CREATE TABLE IF NOT EXISTS cactus (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(200)   NOT NULL,
    description TEXT,
    category_id INTEGER        NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    base_price  NUMERIC(10,2)  NOT NULL CHECK (base_price >= 0),
    created_at  TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_cactus_category ON cactus(category_id);

-- ─── MEDIA ───────────────────────────────────────────────────
CREATE TYPE media_type AS ENUM ('Image', 'Video');

CREATE TABLE IF NOT EXISTS media (
    id         SERIAL PRIMARY KEY,
    cactus_id  INTEGER    NOT NULL REFERENCES cactus(id) ON DELETE CASCADE,
    type       media_type NOT NULL,
    url        TEXT       NOT NULL,
    sort_order SMALLINT   NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_media_cactus ON media(cactus_id);

-- ─── USERS (minimal auth stub) ───────────────────────────────
CREATE TABLE IF NOT EXISTS users (
    id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    username   VARCHAR(100) NOT NULL UNIQUE,
    email      VARCHAR(255) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

INSERT INTO users (username, email) VALUES
  ('alice_t',   'alice@example.com'),
  ('bob_k',     'bob@example.com'),
  ('carol_m',   'carol@example.com'),
  ('dave_r',    'dave@example.com');

-- ─── AUCTION ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS auction (
    id            SERIAL PRIMARY KEY,
    cactus_id     INTEGER        NOT NULL UNIQUE REFERENCES cactus(id) ON DELETE CASCADE,
    start_price   NUMERIC(10,2)  NOT NULL CHECK (start_price >= 0),
    current_price NUMERIC(10,2)  NOT NULL,
    bid_increment NUMERIC(10,2)  NOT NULL DEFAULT 50.00,
    ends_at       TIMESTAMPTZ    NOT NULL,
    is_active     BOOLEAN        NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    CONSTRAINT current_gte_start CHECK (current_price >= start_price)
);

CREATE INDEX idx_auction_cactus   ON auction(cactus_id);
CREATE INDEX idx_auction_is_active ON auction(is_active);
CREATE INDEX idx_auction_ends_at   ON auction(ends_at);

-- ─── BID ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS bid (
    id         SERIAL PRIMARY KEY,
    auction_id INTEGER        NOT NULL REFERENCES auction(id) ON DELETE CASCADE,
    user_id    UUID           NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
    amount     NUMERIC(10,2)  NOT NULL CHECK (amount > 0),
    placed_at  TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_bid_auction ON bid(auction_id);
CREATE INDEX idx_bid_user    ON bid(user_id);
CREATE INDEX idx_bid_placed  ON bid(placed_at DESC);

-- ─── SEED DATA (prices in Indian rupees) ─────────────────────
-- Products 1, 2, 4 and 6 have demo auctions below. The rest of the demo
-- catalogue is added by pushpayan-catalog-migration.sql.
-- No photos are included: upload real ones from the Admin dashboard.
INSERT INTO cactus (name, description, category_id, base_price) VALUES
  ('Desert Rose Bonsai (Adenium)',      'A 3-year-old adenium with a thick, sculpted trunk and bright pink flowers several times a year. Loves full sun on a balcony or terrace.', 1, 499.00),
  ('Alphonso Mango – Grafted, 4–5 ft',  'Well-rooted grafted Alphonso (Hapus) mango in a 12-inch bag. With good care it starts fruiting in 2–3 years.',                           2, 1799.00),
  ('Money Plant (Golden Pothos)',       'Easy trailing plant that cleans indoor air. Happy in low light and needs water about once a week. Comes in a 6-inch pot.',             3, 299.00),
  ('Bougainvillea – Magenta',           'Hardy, fast-growing climber that covers walls, fences and arches in vivid magenta flowers for most of the year.',                     1, 349.00),
  ('Glazed Ceramic Pot – 8 inch',       'Hand-glazed ceramic pot in sage green with a drainage hole and matching saucer.',                                                     4, 449.00),
  ('Fiddle Leaf Fig – 3 ft',            'Statement indoor tree with large, glossy violin-shaped leaves. Likes bright, indirect light near a window.',                           3, 899.00),
  ('Gardening Tool Kit (5 pieces)',     'Trowel, transplanter, cultivator, pruning shears and gloves for everyday garden jobs.',                                               5, 599.00),
  ('Teak Saplings (pack of 20)',        'Healthy one-year teak saplings for farm boundaries and timber plantations. About 1–1.5 ft tall.',                                      2, 1099.00);

-- Seed auctions (active for 48 h from now)
INSERT INTO auction (cactus_id, start_price, current_price, bid_increment, ends_at) VALUES
  (1,  499.00,  770.00,  50.00,  NOW() + INTERVAL '2 hours 34 minutes'),
  (2, 1799.00, 2500.00, 100.00,  NOW() + INTERVAL '3 hours 45 minutes'),
  (4,  349.00,  620.00,  50.00,  NOW() + INTERVAL '5 hours 12 minutes'),
  (6,  899.00, 1440.00, 100.00,  NOW() + INTERVAL '1 hour 8 minutes');

-- Seed bids
INSERT INTO bid (auction_id, user_id, amount, placed_at) VALUES
  (1,(SELECT id FROM users WHERE username='carol_m'),  600.00, NOW() - INTERVAL '1 hour'),
  (1,(SELECT id FROM users WHERE username='bob_k'),    700.00, NOW() - INTERVAL '18 minutes'),
  (1,(SELECT id FROM users WHERE username='alice_t'),  770.00, NOW() - INTERVAL '2 minutes'),
  (2,(SELECT id FROM users WHERE username='alice_t'), 2300.00, NOW() - INTERVAL '30 minutes'),
  (2,(SELECT id FROM users WHERE username='dave_r'),  2500.00, NOW() - INTERVAL '5 minutes'),
  (3,(SELECT id FROM users WHERE username='carol_m'),  540.00, NOW() - INTERVAL '45 minutes'),
  (3,(SELECT id FROM users WHERE username='dave_r'),   620.00, NOW() - INTERVAL '12 minutes'),
  (4,(SELECT id FROM users WHERE username='bob_k'),   1100.00, NOW() - INTERVAL '2 hours'),
  (4,(SELECT id FROM users WHERE username='alice_t'), 1300.00, NOW() - INTERVAL '22 minutes'),
  (4,(SELECT id FROM users WHERE username='carol_m'), 1440.00, NOW() - INTERVAL '3 minutes');

-- ─── FUNCTION: auto-update updated_at ────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_cactus_updated_at   BEFORE UPDATE ON cactus   FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_auction_updated_at  BEFORE UPDATE ON auction  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ─── VIEW: auction summary ────────────────────────────────────
CREATE OR REPLACE VIEW v_auction_summary AS
SELECT
  a.id              AS auction_id,
  c.id              AS cactus_id,
  c.name            AS cactus_name,
  cat.name          AS category,
  a.start_price,
  a.current_price,
  a.bid_increment,
  a.ends_at,
  a.is_active,
  COUNT(b.id)       AS total_bids,
  MAX(b.placed_at)  AS last_bid_at
FROM auction a
JOIN cactus c   ON c.id  = a.cactus_id
JOIN categories cat ON cat.id = c.category_id
LEFT JOIN bid b ON b.auction_id = a.id
GROUP BY a.id, c.id, c.name, cat.name;
