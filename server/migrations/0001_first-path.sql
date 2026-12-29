-- Up Migration

-- Tables for the first prototype path: register, Search, like, accept.
-- Terms follow CONTEXT.md.
--
-- Everything lives in its own schema, not in "public", because Supabase offers
-- "public" to clients directly. Clients reach data only through the core (ADR 0006).
CREATE SCHEMA tribeo;
REVOKE ALL ON SCHEMA tribeo FROM PUBLIC;

-- Accounts ------------------------------------------------------------------

-- The id is the Supabase sign-in id. Email and password stay with Supabase.
CREATE TABLE tribeo.logins (
  id         uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tribeo.towns (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name      text NOT NULL,
  region    text NOT NULL, -- tells towns with the same name apart
  latitude  double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180)
);
CREATE INDEX towns_name ON tribeo.towns (lower(name) text_pattern_ops);

CREATE TABLE tribeo.users (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login_id               uuid NOT NULL UNIQUE REFERENCES tribeo.logins ON DELETE CASCADE,
  gender                 text NOT NULL CHECK (gender IN ('female', 'male', 'divers')), -- never returned to another account
  year_of_birth          smallint NOT NULL CHECK (year_of_birth BETWEEN 1900 AND 2100),
  languages              text[] NOT NULL CHECK (cardinality(languages) > 0 AND array_position(languages, NULL) IS NULL),
  town_id                bigint NOT NULL REFERENCES tribeo.towns,
  radius_km              smallint NOT NULL CHECK (radius_km IN (2, 5, 10, 25, 50)),
  declared_adult_at      timestamptz NOT NULL,
  created_at             timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tribeo.consents (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  purpose      text NOT NULL CHECK (purpose IN ('dating')),
  text_version text NOT NULL,
  given_at     timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz CHECK (withdrawn_at >= given_at)
);
CREATE INDEX consents_user ON tribeo.consents (user_id);
CREATE UNIQUE INDEX consents_one_active ON tribeo.consents (user_id, purpose) WHERE withdrawn_at IS NULL;

CREATE TABLE tribeo.providers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login_id      uuid NOT NULL UNIQUE REFERENCES tribeo.logins ON DELETE CASCADE,
  name          text NOT NULL,
  address       text NOT NULL,
  category      text NOT NULL,
  contact_email text NOT NULL,
  contact_phone text,
  website       text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Events --------------------------------------------------------------------

CREATE TABLE tribeo.events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id     uuid NOT NULL REFERENCES tribeo.providers ON DELETE CASCADE,
  title           text NOT NULL CHECK (title <> ''),
  description     text NOT NULL CHECK (description <> ''),
  who_is_it_for   text NOT NULL CHECK (who_is_it_for <> ''),
  category        text NOT NULL CHECK (category IN (
                    'culture_stage', 'going_out_social', 'sport_outdoors', 'learning_creative',
                    'business_networking', 'community_engagement', 'kids_family', 'other')),
  min_age         smallint NOT NULL DEFAULT 0 CHECK (min_age IN (0, 6, 12, 16, 18, 21, 30, 40, 50, 60, 65)),
  max_age         smallint CHECK (max_age IN (6, 12, 16, 18, 21, 30, 40, 50, 60, 65)), -- NULL: no limit
  open_to_gender  text NOT NULL CHECK (open_to_gender IN ('all', 'female', 'male', 'divers')),
  language        text NOT NULL,
  is_free         boolean NOT NULL,
  price_note      text,
  capacity        integer CHECK (capacity > 0), -- per Occurrence, NULL: no limit
  notes           text,
  image_path      text,
  image_alt       text,
  recurrence_rule text, -- iCalendar RRULE, NULL: happens once
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (max_age >= min_age),
  CHECK (is_free OR price_note IS NOT NULL),
  CHECK (image_path IS NULL OR image_alt IS NOT NULL)
);
CREATE INDEX events_provider ON tribeo.events (provider_id);

-- Every Event has at least one Occurrence, also when it happens only once.
-- Time and place sit here because changing either cancels this Occurrence and
-- creates a new one, while the old one keeps what people had accepted.
CREATE TABLE tribeo.occurrences (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id       uuid NOT NULL REFERENCES tribeo.events ON DELETE CASCADE,
  starts_at      timestamptz NOT NULL,
  ends_at        timestamptz NOT NULL,
  venue_name     text NOT NULL,
  address        text, -- NULL when the Provider set a pin instead
  town_name      text NOT NULL,
  latitude       double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude      double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  how_to_find_us text,
  cancelled_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX occurrences_event ON tribeo.occurrences (event_id);
CREATE INDEX occurrences_upcoming ON tribeo.occurrences (starts_at) WHERE cancelled_at IS NULL;

-- Likes and acceptances -----------------------------------------------------

CREATE TABLE tribeo.liked_events (
  user_id  uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES tribeo.events ON DELETE CASCADE,
  liked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id)
);
CREATE INDEX liked_events_event ON tribeo.liked_events (event_id);

CREATE TABLE tribeo.liked_providers (
  user_id     uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  provider_id uuid NOT NULL REFERENCES tribeo.providers ON DELETE CASCADE,
  liked_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider_id)
);
CREATE INDEX liked_providers_provider ON tribeo.liked_providers (provider_id);

-- Capacity is checked by the core, which locks the Occurrence while accepting.
CREATE TABLE tribeo.accepted_events (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  occurrence_id uuid NOT NULL REFERENCES tribeo.occurrences ON DELETE CASCADE,
  accepted_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, occurrence_id)
);
CREATE INDEX accepted_events_occurrence ON tribeo.accepted_events (occurrence_id);

CREATE TABLE tribeo.guests (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  accepted_event_id uuid NOT NULL REFERENCES tribeo.accepted_events ON DELETE CASCADE,
  kind              text NOT NULL CHECK (kind IN ('child', 'partner', 'friend', 'other')),
  child_age_band    text CHECK (child_age_band IN ('0-2', '3-5', '6-9', '10-13', '14-17')),
  CHECK ((kind = 'child') = (child_age_band IS NOT NULL))
);
CREATE INDEX guests_accepted_event ON tribeo.guests (accepted_event_id);

-- AI provenance -------------------------------------------------------------

-- One row per judge call, for cost tracking. Holds neither the Feed Request nor
-- who typed it: nothing about a Search is stored.
CREATE TABLE tribeo.ai_calls (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  purpose      text NOT NULL CHECK (purpose IN ('feed_request')),
  model        text NOT NULL,
  input_tokens integer NOT NULL CHECK (input_tokens >= 0),
  called_at    timestamptz NOT NULL DEFAULT now()
);

-- Down Migration

DROP SCHEMA tribeo CASCADE;
