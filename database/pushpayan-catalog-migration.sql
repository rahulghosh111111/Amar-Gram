-- =============================================================
--  Pushpayan Nursery catalogue
--  Applied once by `npm run setup-db`.
--
--  Databases created before the rebrand still hold the old CactusMart demo
--  data. This migration:
--    1. renames the four old categories and adds the fifth
--    2. turns the eight demo cacti into nursery products, keeping their ids so
--       carts, orders, auctions and bids stay linked
--    3. removes the old demo cactus photos
--    4. adds the rest of the demo catalogue (only products that don't exist yet)
--  On a new database the seed already has the categories and the first eight
--  products, so only step 4 adds anything. Products you added yourself are
--  never changed.
-- =============================================================

-- 1. Categories
UPDATE categories SET name = 'Indoor & Air-Purifying Plants' WHERE name = 'Indoor';
UPDATE categories SET name = 'Fruit & Timber Saplings'       WHERE name = 'Outdoor';
UPDATE categories SET name = 'Pots & Planters'               WHERE name = 'Rare';
UPDATE categories SET name = 'Flowering & Ornamental Plants' WHERE name = 'Flowering';

INSERT INTO categories (name, description) VALUES
  ('Flowering & Ornamental Plants', 'Seasonal flowers, roses, hibiscus, marigolds and decorative outdoor foliage.'),
  ('Fruit & Timber Saplings',       'Grafted fruit trees (mango, guava, lemon and more) and shade/forestry saplings for farms and home gardens.'),
  ('Indoor & Air-Purifying Plants', 'Low-maintenance houseplants, succulents and tabletop plants.'),
  ('Pots & Planters',               'Plastic, ceramic and clay pots in various sizes.'),
  ('Gardening Supplies',            'Potting soil mixes, organic manure and vermicompost, fertilisers and basic gardening tools.')
ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description;

-- The full demo catalogue (name, category, price in ₹, description)
CREATE TEMP TABLE pushpayan_demo (name TEXT PRIMARY KEY, category TEXT, price NUMERIC(10,2), description TEXT);
INSERT INTO pushpayan_demo VALUES
  -- Flowering & Ornamental Plants
  ('Desert Rose Bonsai (Adenium)',              'Flowering & Ornamental Plants',  499, 'A 3-year-old adenium with a thick, sculpted trunk and bright pink flowers several times a year. Loves full sun on a balcony or terrace.'),
  ('Bougainvillea – Magenta',                   'Flowering & Ornamental Plants',  349, 'Hardy, fast-growing climber that covers walls, fences and arches in vivid magenta flowers for most of the year.'),
  ('Desi Red Rose',                             'Flowering & Ornamental Plants',  149, 'Fragrant deep-red Indian rose that flowers from October to March. Supplied in a 6-inch nursery bag.'),
  ('Double Red Hibiscus',                       'Flowering & Ornamental Plants',  199, 'Large, ruffled double flowers almost every day in summer. Grows into a bushy shrub in full sun.'),
  ('African Marigold Seedlings (tray of 6)',    'Flowering & Ornamental Plants',   99, 'Bright orange and yellow marigolds for beds, borders and festive garlands. Ready to transplant.'),
  -- Fruit & Timber Saplings
  ('Alphonso Mango – Grafted, 4–5 ft',          'Fruit & Timber Saplings',       1799, 'Well-rooted grafted Alphonso (Hapus) mango in a 12-inch bag. With good care it starts fruiting in 2–3 years.'),
  ('Thai Pink Guava – Grafted',                 'Fruit & Timber Saplings',        299, 'Heavy-bearing guava with sweet pink flesh. Fruits within a year of planting and also grows well in a large pot.'),
  ('Kagzi Lemon – Grafted',                     'Fruit & Timber Saplings',        249, 'Thin-skinned, juicy lemons through most of the year. Compact enough for a big pot on the terrace.'),
  ('Teak Saplings (pack of 20)',                'Fruit & Timber Saplings',       1099, 'Healthy one-year teak saplings for farm boundaries and timber plantations. About 1–1.5 ft tall.'),
  ('Neem Sapling',                              'Fruit & Timber Saplings',         69, 'Fast-growing shade tree with medicinal leaves. Ideal for roadsides, farm borders and large gardens.'),
  -- Indoor & Air-Purifying Plants
  ('Fiddle Leaf Fig – 3 ft',                    'Indoor & Air-Purifying Plants',  899, 'Statement indoor tree with large, glossy violin-shaped leaves. Likes bright, indirect light near a window.'),
  ('Money Plant (Golden Pothos)',               'Indoor & Air-Purifying Plants',  299, 'Easy trailing plant that cleans indoor air. Happy in low light and needs water about once a week. Comes in a 6-inch pot.'),
  ('Snake Plant (Sansevieria)',                 'Indoor & Air-Purifying Plants',  349, 'One of the best air-purifying plants. Tolerates low light and missed waterings: perfect for bedrooms and offices.'),
  ('Areca Palm',                                'Indoor & Air-Purifying Plants',  499, 'Feathery indoor palm, 2–3 ft tall, that adds humidity and filters the air in living rooms.'),
  ('Succulent Trio',                            'Indoor & Air-Purifying Plants',  399, 'Three easy-care succulents in small ceramic pots, made for desks and windowsills.'),
  -- Pots & Planters
  ('Glazed Ceramic Pot – 8 inch',               'Pots & Planters',                449, 'Hand-glazed ceramic pot in sage green with a drainage hole and matching saucer.'),
  ('Terracotta Clay Pot – 10 inch',             'Pots & Planters',                199, 'Classic breathable clay pot that keeps roots cool. Great for herbs, succulents and flowering plants.'),
  ('Plastic Nursery Pots – 12 inch (pack of 5)', 'Pots & Planters',               249, 'Light, UV-stabilised pots with drainage holes for terraces and kitchen gardens.'),
  -- Gardening Supplies
  ('Organic Vermicompost – 5 kg',               'Gardening Supplies',             249, 'Rich, odour-free worm compost that improves the soil and feeds plants naturally. Suits every plant in the garden.'),
  ('Ready Potting Mix – 10 kg',                 'Gardening Supplies',             349, 'Balanced mix of garden soil, cocopeat and compost. Open the bag and plant: no mixing needed.'),
  ('NPK 19:19:19 Fertiliser – 1 kg',            'Gardening Supplies',             199, 'Water-soluble balanced fertiliser for healthy leaves, roots and flowers. Dissolve in water and use as directed on the pack.'),
  ('Gardening Tool Kit (5 pieces)',             'Gardening Supplies',             599, 'Trowel, transplanter, cultivator, pruning shears and gloves for everyday garden jobs.');

-- 2. The eight old demo cacti become nursery products (same ids)
UPDATE cactus c
SET    name        = d.name,
       description = d.description,
       base_price  = d.price,
       category_id = (SELECT id FROM categories WHERE name = d.category)
FROM  (VALUES
        ('Golden Barrel',    'Desert Rose Bonsai (Adenium)'),
        ('Saguaro Giant',    'Alphonso Mango – Grafted, 4–5 ft'),
        ('Moon Cactus',      'Money Plant (Golden Pothos)'),
        ('Christmas Cactus', 'Bougainvillea – Magenta'),
        ('Prickly Pear',     'Glazed Ceramic Pot – 8 inch'),
        ('Bishop''s Cap',    'Fiddle Leaf Fig – 3 ft'),
        ('Ferocactus',       'Gardening Tool Kit (5 pieces)'),
        ('Peruvian Torch',   'Teak Saplings (pack of 20)')
      ) AS m(old_name, new_name)
JOIN   pushpayan_demo d ON d.name = m.new_name
WHERE  c.name = m.old_name
  AND  NOT EXISTS (SELECT 1 FROM cactus x WHERE x.name = m.new_name);

-- 3. Old demo photos of cacti (and the placeholder video)
DELETE FROM media WHERE url IN (
  'https://images.unsplash.com/photo-1610587736816-c9c3a85e4b2b?w=800',
  'https://images.unsplash.com/photo-1598335784038-5e2efca99df7?w=800',
  'https://images.unsplash.com/photo-1484820540004-14229fe36ca4?w=800',
  'https://images.unsplash.com/photo-1541128603127-c6ecd742f3bc?w=800',
  'https://www.youtube.com/embed/dQw4w9WgXcQ',
  'https://images.unsplash.com/photo-1508193638397-1c4234db14d8?w=800',
  'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?w=800',
  'https://images.unsplash.com/photo-1467043198406-dc953a3defa0?w=800'
);

-- 4. Add the demo products that aren't there yet
INSERT INTO cactus (name, description, category_id, base_price)
SELECT d.name, d.description, cat.id, d.price
FROM   pushpayan_demo d
JOIN   categories cat ON cat.name = d.category
WHERE  NOT EXISTS (SELECT 1 FROM cactus c WHERE c.name = d.name)
ORDER  BY cat.id, d.price;

DROP TABLE pushpayan_demo;
