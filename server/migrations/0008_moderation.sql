-- Up Migration

-- Reports, what Admins decide, and what is left to clean up afterwards.

-- Made by a developer with scripts/create-admin.ts, never by registering. Such a Login owns nothing else.
CREATE TABLE tribeo.admins (
  login_id   uuid PRIMARY KEY REFERENCES tribeo.logins ON DELETE CASCADE,
  name       text NOT NULL CHECK (name <> ''),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Deleted by an Admin. The rows stay for the Statement of Reasons and the counts, but nobody is shown them.
ALTER TABLE tribeo.events ADD COLUMN deleted_at timestamptz;
ALTER TABLE tribeo.occurrences ADD COLUMN deleted_at timestamptz;

CREATE TABLE tribeo.reports (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- About an Event or a Login. No foreign keys: the Report outlives both.
  event_id           uuid,
  event_title        text,
  login_id           uuid,
  reason             text NOT NULL,
  description        text NOT NULL CHECK (description <> ''),
  filed_at           timestamptz NOT NULL,
  reporter_login_id  uuid REFERENCES tribeo.logins ON DELETE SET NULL, -- NULL: an Admin, or that Login is deleted
  admin_name         text, -- who filed it, when it was an Admin
  -- Where a User was reported from. There is no copy of the chat: when it is deleted, these become NULL.
  chat_kind          text CHECK (chat_kind IN ('event', 'pair')),
  chat_event_title   text,
  chat_starts_at     timestamptz,
  reporter_member_id uuid REFERENCES tribeo.chat_members ON DELETE SET NULL,
  reported_member_id uuid REFERENCES tribeo.chat_members ON DELETE SET NULL,
  resolved_at        timestamptz,
  resolved_by        text,
  outcome            text,
  CHECK ((event_id IS NULL) <> (login_id IS NULL)),
  CHECK ((event_id IS NULL) = (event_title IS NULL)),
  CHECK (reason IN ('illegal', 'misleading', 'not_an_event', 'unsafe', 'other') OR event_id IS NULL),
  CHECK (reason IN ('harassment', 'fake', 'underage', 'spam', 'other') OR login_id IS NULL),
  CHECK ((resolved_at IS NULL) = (outcome IS NULL) AND (resolved_at IS NULL) = (resolved_by IS NULL))
);
CREATE INDEX reports_event ON tribeo.reports (event_id);
CREATE INDEX reports_login ON tribeo.reports (login_id);
CREATE INDEX reports_reporter_member ON tribeo.reports (reporter_member_id);
CREATE INDEX reports_reported_member ON tribeo.reports (reported_member_id);
-- One open Report per person about the same thing.
CREATE UNIQUE INDEX reports_one_open_event ON tribeo.reports (reporter_login_id, event_id) WHERE resolved_at IS NULL;
CREATE UNIQUE INDEX reports_one_open_login ON tribeo.reports (reporter_login_id, login_id) WHERE resolved_at IS NULL;

-- Two Users of whom one reported the other. They are never paired again; neither is told.
CREATE TABLE tribeo.kept_apart (
  user_a uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  user_b uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  PRIMARY KEY (user_a, user_b),
  CHECK (user_a < user_b)
);
CREATE INDEX kept_apart_b ON tribeo.kept_apart (user_b);

CREATE TABLE tribeo.warnings (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login_id  uuid NOT NULL REFERENCES tribeo.logins ON DELETE CASCADE,
  report_id uuid UNIQUE REFERENCES tribeo.reports ON DELETE SET NULL,
  conduct   text NOT NULL CHECK (conduct <> ''),
  warned_at timestamptz NOT NULL,
  warned_by text NOT NULL
);
CREATE INDEX warnings_login ON tribeo.warnings (login_id);

-- Statements of Reasons, the audit trail of what Admins deleted.
CREATE TABLE tribeo.statements (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind           text NOT NULL CHECK (kind IN ('login', 'event', 'occurrence')),
  login_id       uuid, -- of the deleted Login; no foreign key, because it is gone
  email          text, -- the address of the deleted Login, kept as long as this row
  ground         text CHECK (ground IN ('criminal_conduct', 'under_18', 'false_identity', 'continued_harassment')),
  event_id       uuid,
  event_title    text,
  starts_at      timestamptz, -- of the deleted Occurrence
  provider_id    uuid REFERENCES tribeo.providers ON DELETE SET NULL, -- who may read it
  facts          text NOT NULL CHECK (facts <> ''),
  rule_broken    text NOT NULL CHECK (rule_broken <> ''),
  how_to_contest text NOT NULL CHECK (how_to_contest <> ''),
  decided_at     timestamptz NOT NULL,
  decided_by     text NOT NULL,
  CHECK ((kind = 'login') = (login_id IS NOT NULL) AND (kind = 'login') = (ground IS NOT NULL)),
  CHECK ((kind = 'login') = (event_id IS NULL) AND (kind = 'login') = (event_title IS NULL)),
  CHECK ((kind = 'occurrence') = (starts_at IS NOT NULL))
);
CREATE INDEX statements_login ON tribeo.statements (login_id);
CREATE INDEX statements_event ON tribeo.statements (event_id);
CREATE INDEX statements_provider ON tribeo.statements (provider_id);

-- What the app tells a User the next time it is opened.
CREATE TABLE tribeo.notices (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('event_cancelled', 'report_resolved')),
  event_title text,
  starts_at   timestamptz,
  outcome     text,
  created_at  timestamptz NOT NULL,
  CHECK (kind <> 'event_cancelled' OR (event_title IS NOT NULL AND starts_at IS NOT NULL AND outcome IS NULL)),
  CHECK (kind <> 'report_resolved' OR outcome IS NOT NULL)
);
CREATE INDEX notices_user ON tribeo.notices (user_id);

-- What outside services still have to delete. Written together with the deletion here, so that nothing is forgotten.
CREATE TABLE tribeo.leftovers (
  kind text NOT NULL CHECK (kind IN ('sign_in', 'image', 'photo')),
  ref  text NOT NULL,
  PRIMARY KEY (kind, ref)
);

-- Down Migration

DROP TABLE tribeo.leftovers, tribeo.notices, tribeo.statements, tribeo.warnings, tribeo.kept_apart, tribeo.reports, tribeo.admins;
ALTER TABLE tribeo.occurrences DROP COLUMN deleted_at;
ALTER TABLE tribeo.events DROP COLUMN deleted_at;
