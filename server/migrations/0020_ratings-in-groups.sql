-- Up Migration

-- What is shown of the Provider Rating. It takes in new ratings only three at a time: from a change by a single one,
-- a Provider whose Event had one guest would know that guest's stars.
ALTER TABLE tribeo.providers
  ADD COLUMN shown_rating_sum   integer NOT NULL DEFAULT 0,
  ADD COLUMN shown_rating_count integer NOT NULL DEFAULT 0;
UPDATE tribeo.providers SET shown_rating_sum = rating_sum, shown_rating_count = rating_count WHERE rating_count >= 3; -- what is public already stays
ALTER TABLE tribeo.providers ADD CONSTRAINT providers_shown_rating CHECK (
  shown_rating_count <= rating_count AND shown_rating_sum BETWEEN shown_rating_count AND 5 * shown_rating_count);

-- Down Migration

ALTER TABLE tribeo.providers DROP COLUMN shown_rating_sum, DROP COLUMN shown_rating_count;
