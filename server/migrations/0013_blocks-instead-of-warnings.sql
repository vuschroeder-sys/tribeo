-- Up Migration

-- A User who wants nothing more to do with another one. The other one is never told.
CREATE TABLE tribeo.blocks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id  uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  blocked_id  uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  -- Where the two met, so that the blocker can tell two people of the same name apart.
  event_title text NOT NULL,
  starts_at   timestamptz NOT NULL,
  blocked_at  timestamptz NOT NULL,
  UNIQUE (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX blocks_blocked ON tribeo.blocks (blocked_id);

-- Messages in an Event Chat that this member does not get. They stay withheld when the Block is undone:
-- if they suddenly appeared, the blocked side would know. Only what the blocker could read before
-- the Block comes back; block_id marks that.
CREATE TABLE tribeo.withheld_messages (
  member_id  uuid NOT NULL REFERENCES tribeo.chat_members ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES tribeo.messages ON DELETE CASCADE,
  block_id   uuid REFERENCES tribeo.blocks ON DELETE SET NULL,
  PRIMARY KEY (member_id, message_id)
);
CREATE INDEX withheld_messages_message ON tribeo.withheld_messages (message_id);
CREATE INDEX withheld_messages_block ON tribeo.withheld_messages (block_id);

CREATE TABLE tribeo.blocked_providers (
  user_id     uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  provider_id uuid NOT NULL REFERENCES tribeo.providers ON DELETE CASCADE,
  blocked_at  timestamptz NOT NULL,
  PRIMARY KEY (user_id, provider_id)
);
CREATE INDEX blocked_providers_provider ON tribeo.blocked_providers (provider_id);

-- The ids of a Pair Chat and its two members outlive the chat, so that either can still block or report
-- the other after the Pair has ended.
ALTER TABLE tribeo.pairs ADD COLUMN chat_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
ALTER TABLE tribeo.pair_members ADD COLUMN member_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
UPDATE tribeo.pairs p SET chat_id = c.id FROM tribeo.chats c WHERE c.pair_id = p.id;
UPDATE tribeo.pair_members pm SET member_id = m.id
FROM tribeo.chats c JOIN tribeo.chat_members m ON m.chat_id = c.id JOIN tribeo.accepted_events a ON a.id = m.accepted_event_id
WHERE c.pair_id = pm.pair_id AND a.user_id = pm.user_id;

-- Tribeo does not judge harassment between Users any more, so there are no Warnings, and harassment is no
-- ground for deleting a Login. There were only made-up Statements with that ground.
DROP TABLE tribeo.warnings;
DELETE FROM tribeo.statements WHERE ground = 'continued_harassment';
ALTER TABLE tribeo.statements DROP CONSTRAINT statements_ground_check,
  ADD CONSTRAINT statements_ground_check CHECK (ground IN ('criminal_conduct', 'under_18', 'false_identity'));

-- Down Migration

ALTER TABLE tribeo.statements DROP CONSTRAINT statements_ground_check,
  ADD CONSTRAINT statements_ground_check CHECK (ground IN ('criminal_conduct', 'under_18', 'false_identity', 'continued_harassment'));
CREATE TABLE tribeo.warnings (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login_id  uuid NOT NULL REFERENCES tribeo.logins ON DELETE CASCADE,
  report_id uuid UNIQUE REFERENCES tribeo.reports ON DELETE SET NULL,
  conduct   text NOT NULL CHECK (conduct <> ''),
  warned_at timestamptz NOT NULL,
  warned_by text NOT NULL
);
CREATE INDEX warnings_login ON tribeo.warnings (login_id);
ALTER TABLE tribeo.pair_members DROP COLUMN member_id;
ALTER TABLE tribeo.pairs DROP COLUMN chat_id;
DROP TABLE tribeo.blocked_providers, tribeo.withheld_messages, tribeo.blocks;
