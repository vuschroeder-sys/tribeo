-- Up Migration

-- The Events for which a Pairing cycle is running. A cycle that crashed leaves its row behind,
-- which counts for nothing once its time is over.
CREATE TABLE tribeo.pairing_runs (
  occurrence_id uuid PRIMARY KEY REFERENCES tribeo.occurrences ON DELETE CASCADE,
  run_id        uuid NOT NULL,
  busy_until    timestamptz NOT NULL
);

-- Down Migration

DROP TABLE tribeo.pairing_runs;
