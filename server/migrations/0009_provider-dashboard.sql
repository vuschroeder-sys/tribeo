-- Up Migration

-- How often an Event repeats, in the words of the Provider Dashboard. Nothing was ever written to the old column.
ALTER TABLE tribeo.events RENAME COLUMN recurrence_rule TO rhythm; -- NULL: happens once
ALTER TABLE tribeo.events ADD CONSTRAINT events_rhythm CHECK (rhythm IN ('weekly', 'every_two_weeks', 'monthly'));

-- Cancelled because its time or place changed; another Occurrence took its place.
ALTER TABLE tribeo.occurrences ADD COLUMN was_moved boolean NOT NULL DEFAULT false;
ALTER TABLE tribeo.occurrences ADD CONSTRAINT occurrences_moved_is_cancelled CHECK (NOT was_moved OR cancelled_at IS NOT NULL);

-- Down Migration

ALTER TABLE tribeo.occurrences DROP COLUMN was_moved;
ALTER TABLE tribeo.events DROP CONSTRAINT events_rhythm;
ALTER TABLE tribeo.events RENAME COLUMN rhythm TO recurrence_rule;
