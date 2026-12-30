-- Up Migration

-- The date a notice is about. When a date is moved, this points on to the one that took its place.
ALTER TABLE tribeo.notices ADD COLUMN occurrence_id uuid REFERENCES tribeo.occurrences ON DELETE SET NULL;
CREATE INDEX notices_occurrence ON tribeo.notices (occurrence_id);

-- A reported Event as it was at that moment: its texts, dates and places, because the Provider may change them.
-- NULL: a Report about a Login, or one filed before this column existed. Goes with the Report.
ALTER TABLE tribeo.reports ADD COLUMN event_as_reported jsonb;
ALTER TABLE tribeo.reports ADD CONSTRAINT reports_as_reported_is_event CHECK (event_as_reported IS NULL OR event_id IS NOT NULL);

-- Down Migration

ALTER TABLE tribeo.reports DROP COLUMN event_as_reported;
ALTER TABLE tribeo.notices DROP COLUMN occurrence_id;
