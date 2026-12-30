-- Up Migration

-- One row: switches an Admin will set for all of Tribeo.
CREATE TABLE tribeo.settings (
  only_row     boolean PRIMARY KEY DEFAULT true CHECK (only_row),
  launch_phase boolean NOT NULL DEFAULT true -- Memberships cost nothing and are given to whoever asks for Pairing
);
INSERT INTO tribeo.settings DEFAULT VALUES;

CREATE TABLE tribeo.memberships (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id   uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  source    text NOT NULL CHECK (source IN ('launch_phase')),
  starts_at timestamptz NOT NULL,
  ends_at   timestamptz CHECK (ends_at > starts_at) -- NULL: no end known yet
);
CREATE INDEX memberships_user ON tribeo.memberships (user_id);

-- What the User tells about themself for Pairing. Never shown to anybody else.
CREATE TABLE tribeo.pairing_profiles (
  user_id         uuid PRIMARY KEY REFERENCES tribeo.users ON DELETE CASCADE,
  who_are_you     text NOT NULL CHECK (who_are_you <> ''),
  looking_for     text NOT NULL CHECK (looking_for <> ''),
  not_looking_for text NOT NULL,
  interests       text NOT NULL,
  job             text NOT NULL,
  industry        text NOT NULL,
  relationship    text NOT NULL CHECK (relationship IN ('single', 'monogamous', 'polyamorous', 'married', 'separated', 'widowed')),
  has_children    boolean NOT NULL,
  education       text CHECK (education IN ('school', 'vocational', 'bachelor', 'master', 'doctorate')),
  wished_genders  text[] NOT NULL CHECK (wished_genders <@ ARRAY['female', 'male', 'divers']), -- empty: does not matter
  wished_age_min  int CHECK (wished_age_min >= 18),
  wished_age_max  int CHECK (wished_age_max >= wished_age_min),
  version         int NOT NULL DEFAULT 1 -- goes up when a judge would read something else than before
);

-- Exists only while the User consents to dating.
CREATE TABLE tribeo.dating_sections (
  user_id           uuid PRIMARY KEY REFERENCES tribeo.users ON DELETE CASCADE,
  intent            text NOT NULL CHECK (intent IN ('partnership', 'sex', 'open')),
  height_cm         int NOT NULL CHECK (height_cm BETWEEN 100 AND 250),
  wished_height_min int,
  wished_height_max int CHECK (wished_height_max >= wished_height_min),
  physique          text NOT NULL CHECK (physique IN ('lean', 'sportive', 'moderate', 'curvy')),
  wished_physiques  text[] NOT NULL CHECK (wished_physiques <@ ARRAY['lean', 'sportive', 'moderate', 'curvy']) -- empty: does not matter
);

-- Pairing is switched on per Intent; Dating always includes it.
ALTER TABLE tribeo.intents
  ADD COLUMN pairing_since timestamptz, -- NULL: off
  ADD COLUMN looked_at     timestamptz, -- the last time nobody was found; NULL: still looking
  ADD COLUMN next_look_at  timestamptz,
  ADD CHECK (intent <> 'dating' OR pairing_since IS NOT NULL),
  ADD CHECK ((pairing_since IS NULL) = (next_look_at IS NULL));

-- An ended Pair stays as a bare note until the chats of the Event are deleted, so that the same two
-- are not paired again there.
CREATE TABLE tribeo.pairs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurrence_id uuid NOT NULL REFERENCES tribeo.occurrences ON DELETE CASCADE,
  intent        text NOT NULL CHECK (intent IN ('get_in_touch', 'dating')),
  score         real NOT NULL,
  created_at    timestamptz NOT NULL,
  ended_at      timestamptz
);
CREATE INDEX pairs_occurrence ON tribeo.pairs (occurrence_id);
CREATE TABLE tribeo.pair_members (
  pair_id       uuid NOT NULL REFERENCES tribeo.pairs ON DELETE CASCADE,
  occurrence_id uuid NOT NULL REFERENCES tribeo.occurrences ON DELETE CASCADE,
  user_id       uuid REFERENCES tribeo.users ON DELETE SET NULL, -- NULL: deleted the account
  is_open       boolean NOT NULL DEFAULT true
);
CREATE INDEX pair_members_pair ON tribeo.pair_members (pair_id);
CREATE INDEX pair_members_user ON tribeo.pair_members (user_id);
-- However many cycles run at once, nobody has two open Pairs at one Event.
CREATE UNIQUE INDEX pair_members_one_open ON tribeo.pair_members (occurrence_id, user_id) WHERE is_open;

-- How the judge answered, in one direction. Counts only while both Pairing Profiles have these versions.
CREATE TABLE tribeo.pair_judgments (
  occurrence_id     uuid NOT NULL REFERENCES tribeo.occurrences ON DELETE CASCADE,
  intent            text NOT NULL CHECK (intent IN ('get_in_touch', 'dating')),
  user_id           uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  candidate_id      uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  user_version      int NOT NULL,
  candidate_version int NOT NULL,
  suits_intent      double precision NOT NULL,
  nothing_ruled_out double precision NOT NULL,
  model             text NOT NULL,
  judged_at         timestamptz NOT NULL,
  input_tokens      int NOT NULL, -- of the whole call
  PRIMARY KEY (occurrence_id, intent, user_id, candidate_id)
);
CREATE INDEX pair_judgments_user ON tribeo.pair_judgments (user_id);
CREATE INDEX pair_judgments_candidate ON tribeo.pair_judgments (candidate_id);

-- A chat belongs to an Occurrence (Event Chat) or to a Pair there (Pair Chat).
ALTER TABLE tribeo.chats DROP CONSTRAINT chats_occurrence_id_key,
  ADD COLUMN pair_id uuid UNIQUE REFERENCES tribeo.pairs ON DELETE CASCADE;
CREATE UNIQUE INDEX chats_one_event_chat ON tribeo.chats (occurrence_id) WHERE pair_id IS NULL;
CREATE INDEX chats_occurrence ON tribeo.chats (occurrence_id);

ALTER TABLE tribeo.messages ALTER COLUMN text DROP NOT NULL; -- NULL: taken back, because the writer withdrew from the Event

ALTER TABLE tribeo.ai_calls DROP CONSTRAINT ai_calls_purpose_check,
  ADD CONSTRAINT ai_calls_purpose_check CHECK (purpose IN ('feed_request', 'pairing'));

-- Down Migration

DELETE FROM tribeo.ai_calls WHERE purpose = 'pairing';
ALTER TABLE tribeo.ai_calls DROP CONSTRAINT ai_calls_purpose_check,
  ADD CONSTRAINT ai_calls_purpose_check CHECK (purpose IN ('feed_request'));
DELETE FROM tribeo.messages WHERE text IS NULL;
ALTER TABLE tribeo.messages ALTER COLUMN text SET NOT NULL;
DELETE FROM tribeo.chats WHERE pair_id IS NOT NULL;
DROP INDEX tribeo.chats_one_event_chat, tribeo.chats_occurrence;
ALTER TABLE tribeo.chats DROP COLUMN pair_id, ADD CONSTRAINT chats_occurrence_id_key UNIQUE (occurrence_id);
DROP TABLE tribeo.pair_judgments, tribeo.pair_members, tribeo.pairs;
DELETE FROM tribeo.intents WHERE intent = 'dating';
ALTER TABLE tribeo.intents DROP COLUMN next_look_at, DROP COLUMN looked_at, DROP COLUMN pairing_since;
DROP TABLE tribeo.dating_sections, tribeo.pairing_profiles, tribeo.memberships, tribeo.settings;
