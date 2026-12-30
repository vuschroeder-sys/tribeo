-- Up Migration

-- What other Users see of a person. Asked for the first time an Intent is picked.
ALTER TABLE tribeo.users
  ADD COLUMN first_name text CHECK (first_name <> ''),
  ADD COLUMN photo_path text,
  ADD CHECK (photo_path IS NULL OR first_name IS NOT NULL);

-- Why a User who accepted wants to meet others there. Withdrawing the acceptance deletes it.
CREATE TABLE tribeo.intents (
  accepted_event_id uuid NOT NULL REFERENCES tribeo.accepted_events ON DELETE CASCADE,
  intent            text NOT NULL CHECK (intent IN ('get_in_touch', 'dating')),
  chosen_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (accepted_event_id, intent)
);

-- The Event Chat, one per Occurrence, made when the first User joins.
CREATE TABLE tribeo.chats (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurrence_id uuid NOT NULL UNIQUE REFERENCES tribeo.occurrences ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- A member is known to the others by this id, which differs in every chat. When the User withdraws
-- or deletes the account, the link to them is cut and the messages stay without a name.
CREATE TABLE tribeo.chat_members (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id           uuid NOT NULL REFERENCES tribeo.chats ON DELETE CASCADE,
  accepted_event_id uuid REFERENCES tribeo.accepted_events ON DELETE SET NULL,
  left_at           timestamptz, -- NULL: is in the chat
  UNIQUE (chat_id, accepted_event_id)
);
CREATE INDEX chat_members_accepted_event ON tribeo.chat_members (accepted_event_id);

CREATE TABLE tribeo.messages (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  position  bigint GENERATED ALWAYS AS IDENTITY, -- the order; not shown, because it counts all messages on Tribeo
  chat_id   uuid NOT NULL REFERENCES tribeo.chats ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES tribeo.chat_members ON DELETE CASCADE,
  text      text NOT NULL CHECK (text <> ''),
  sent_at   timestamptz NOT NULL
);
CREATE INDEX messages_chat ON tribeo.messages (chat_id, position);
CREATE INDEX messages_member ON tribeo.messages (member_id);

-- Down Migration

DROP TABLE tribeo.messages, tribeo.chat_members, tribeo.chats, tribeo.intents;
ALTER TABLE tribeo.users DROP COLUMN photo_path, DROP COLUMN first_name;
