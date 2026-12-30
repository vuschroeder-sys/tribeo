-- Up Migration

-- Which message is withheld from whom now belongs to the User and no longer to their membership in the chat:
-- withdrawing and coming back, or joining for the first time after a Block was undone, must not bring anything up.
CREATE TABLE tribeo.withheld_from_users (
  user_id    uuid NOT NULL REFERENCES tribeo.users ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES tribeo.messages ON DELETE CASCADE, -- so it is gone with the chat
  block_id   uuid REFERENCES tribeo.blocks ON DELETE SET NULL, -- older than this Block of theirs; comes back with undoing it
  PRIMARY KEY (user_id, message_id)
);
INSERT INTO tribeo.withheld_from_users
SELECT a.user_id, w.message_id, w.block_id FROM tribeo.withheld_messages w
JOIN tribeo.chat_members m ON m.id = w.member_id JOIN tribeo.accepted_events a ON a.id = m.accepted_event_id;
DROP TABLE tribeo.withheld_messages;
ALTER TABLE tribeo.withheld_from_users RENAME TO withheld_messages;
ALTER INDEX tribeo.withheld_from_users_pkey RENAME TO withheld_messages_pkey;
CREATE INDEX withheld_messages_message ON tribeo.withheld_messages (message_id);
CREATE INDEX withheld_messages_block ON tribeo.withheld_messages (block_id);

-- Down Migration

CREATE TABLE tribeo.withheld_from_members (
  member_id  uuid NOT NULL REFERENCES tribeo.chat_members ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES tribeo.messages ON DELETE CASCADE,
  block_id   uuid REFERENCES tribeo.blocks ON DELETE SET NULL,
  PRIMARY KEY (member_id, message_id)
);
INSERT INTO tribeo.withheld_from_members
SELECT m.id, w.message_id, w.block_id FROM tribeo.withheld_messages w JOIN tribeo.messages msg ON msg.id = w.message_id
JOIN tribeo.chat_members m ON m.chat_id = msg.chat_id JOIN tribeo.accepted_events a ON a.id = m.accepted_event_id AND a.user_id = w.user_id;
DROP TABLE tribeo.withheld_messages;
ALTER TABLE tribeo.withheld_from_members RENAME TO withheld_messages;
ALTER INDEX tribeo.withheld_from_members_pkey RENAME TO withheld_messages_pkey;
CREATE INDEX withheld_messages_message ON tribeo.withheld_messages (message_id);
CREATE INDEX withheld_messages_block ON tribeo.withheld_messages (block_id);
