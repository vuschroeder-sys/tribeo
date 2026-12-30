-- Up Migration

-- What a User answered to "did you go?" about a date. Being asked once means: a row here ends the question.
CREATE TABLE tribeo.attendances (
  user_id       uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  occurrence_id uuid NOT NULL REFERENCES tribeo.occurrences ON DELETE CASCADE,
  went          boolean, -- NULL: did not want to say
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
  -- Nobody rates without Attendance.
  FOREIGN KEY (user_id, occurrence_id) REFERENCES tribeo.attendances ON DELETE CASCADE
);
CREATE INDEX ratings_event ON tribeo.ratings (event_id);
-- One rating per person and Event, however many of its dates they went to.
CREATE UNIQUE INDEX ratings_one_per_event ON tribeo.ratings (user_id, event_id);

-- The Provider Rating. Its own numbers, so that it stays when somebody deletes their account.
ALTER TABLE tribeo.providers
  ADD COLUMN rating_sum   integer NOT NULL DEFAULT 0,
  ADD COLUMN rating_count integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT providers_rating CHECK (rating_sum BETWEEN rating_count AND 5 * rating_count);

-- Down Migration

ALTER TABLE tribeo.providers DROP COLUMN rating_sum, DROP COLUMN rating_count;
DROP TABLE tribeo.ratings, tribeo.attendances;
