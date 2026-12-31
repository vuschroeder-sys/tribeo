-- Up Migration

-- How often something was done lately, for the limits in src/core/limits.ts. `who` is a hash: of an email address, an
-- account or an internet address. A row is worthless after its time and deleted by the clock.
CREATE TABLE tribeo.limit_uses (
  name    text NOT NULL,
  who     text NOT NULL,
  uses    integer NOT NULL CHECK (uses >= 0),
  ends_at timestamptz NOT NULL,
  PRIMARY KEY (name, who)
);
CREATE INDEX limit_uses_ends ON tribeo.limit_uses (ends_at);

-- What the AI has read each day (German time), for the ceilings below.
CREATE TABLE tribeo.ai_days (
  day          date NOT NULL,
  purpose      text NOT NULL,
  input_tokens bigint NOT NULL,
  PRIMARY KEY (day, purpose)
);
-- What all Users together may cost in a day, in dollars.
ALTER TABLE tribeo.settings
  ADD COLUMN feed_request_dollars_per_day numeric NOT NULL DEFAULT 5 CHECK (feed_request_dollars_per_day >= 0),
  ADD COLUMN pairing_dollars_per_day      numeric NOT NULL DEFAULT 5 CHECK (pairing_dollars_per_day >= 0);

-- Down Migration

ALTER TABLE tribeo.settings DROP COLUMN feed_request_dollars_per_day, DROP COLUMN pairing_dollars_per_day;
DROP TABLE tribeo.ai_days, tribeo.limit_uses;
