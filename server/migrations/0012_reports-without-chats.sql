-- Up Migration

-- Chats are private to their members: no Admin reads one, and a Report does not even point to it any more.
-- What stays is where a person was reported from: the kind of chat, the title of the Event and its date.
ALTER TABLE tribeo.reports DROP COLUMN reporter_member_id, DROP COLUMN reported_member_id;

-- Down Migration

-- Whom they pointed to is not known any more.
ALTER TABLE tribeo.reports
  ADD COLUMN reporter_member_id uuid REFERENCES tribeo.chat_members ON DELETE SET NULL,
  ADD COLUMN reported_member_id uuid REFERENCES tribeo.chat_members ON DELETE SET NULL;
CREATE INDEX reports_reporter_member ON tribeo.reports (reporter_member_id);
CREATE INDEX reports_reported_member ON tribeo.reports (reported_member_id);
