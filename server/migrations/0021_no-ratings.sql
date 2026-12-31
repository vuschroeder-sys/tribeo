-- Up Migration

-- Tribeo has no ratings and does not ask who went to an Event. Only likes count.
DROP TABLE tribeo.ratings, tribeo.attendances;
ALTER TABLE tribeo.providers
  DROP CONSTRAINT providers_shown_rating, DROP CONSTRAINT providers_rating,
  DROP COLUMN shown_rating_sum, DROP COLUMN shown_rating_count, DROP COLUMN rating_sum, DROP COLUMN rating_count;

-- Down Migration

-- The tables as in 0018 and 0020, but empty: what was in them is gone.
CREATE TABLE tribeo.attendances (
  user_id       uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  occurrence_id uuid NOT NULL REFERENCES tribeo.occurrences ON DELETE CASCADE,
  went          boolean,
  answered_at   timestamptz NOT NULL,
  PRIMARY KEY (user_id, occurrence_id)
);
CREATE INDEX attendances_occurrence ON tribeo.attendances (occurrence_id);
CREATE TABLE tribeo.ratings (
  user_id       uuid NOT NULL,
  occurrence_id uuid NOT NULL,
  event_id      uuid NOT NULL REFERENCES tribeo.events ON DELETE CASCADE,
  stars         smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  PRIMARY KEY (user_id, occurrence_id),
  FOREIGN KEY (user_id, occurrence_id) REFERENCES tribeo.attendances ON DELETE CASCADE
);
CREATE INDEX ratings_event ON tribeo.ratings (event_id);
CREATE UNIQUE INDEX ratings_one_per_event ON tribeo.ratings (user_id, event_id);
ALTER TABLE tribeo.providers
  ADD COLUMN rating_sum         integer NOT NULL DEFAULT 0,
  ADD COLUMN rating_count       integer NOT NULL DEFAULT 0,
  ADD COLUMN shown_rating_sum   integer NOT NULL DEFAULT 0,
  ADD COLUMN shown_rating_count integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT providers_rating CHECK (rating_sum BETWEEN rating_count AND 5 * rating_count),
  ADD CONSTRAINT providers_shown_rating CHECK (
    shown_rating_count <= rating_count AND shown_rating_sum BETWEEN shown_rating_count AND 5 * shown_rating_count);
