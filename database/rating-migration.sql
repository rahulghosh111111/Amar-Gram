-- rating-migration.sql
-- Run once to add rating support to the cactus table.
--   psql -U postgres -d cactusmart -f rating-migration.sql

-- Add rating column (0.0 to 5.0, default NULL = not yet rated)
ALTER TABLE cactus
  ADD COLUMN IF NOT EXISTS rating      NUMERIC(2,1) DEFAULT NULL
    CHECK (rating >= 0 AND rating <= 5),
  ADD COLUMN IF NOT EXISTS rating_count INTEGER      DEFAULT 0
    CHECK (rating_count >= 0);

-- Seed some realistic ratings for existing rows
UPDATE cactus SET rating = 4.8, rating_count = 124 WHERE id = 1;
UPDATE cactus SET rating = 4.5, rating_count =  87 WHERE id = 2;
UPDATE cactus SET rating = 4.9, rating_count = 203 WHERE id = 3;
UPDATE cactus SET rating = 4.2, rating_count =  56 WHERE id = 4;
UPDATE cactus SET rating = 4.6, rating_count =  91 WHERE id = 5;
UPDATE cactus SET rating = 5.0, rating_count =  34 WHERE id = 6;
UPDATE cactus SET rating = 4.3, rating_count =  68 WHERE id = 7;
UPDATE cactus SET rating = 4.7, rating_count = 112 WHERE id = 8;
-- Any others get a default
UPDATE cactus SET rating = 4.0, rating_count = 10
  WHERE rating IS NULL;
