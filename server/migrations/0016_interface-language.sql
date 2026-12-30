-- Up Migration

-- In which language Tribeo talks to this person: emails, app and websites. Not the languages they speak,
-- which are in users.languages and decide what they find.
ALTER TABLE tribeo.logins
  ADD COLUMN interface_language text NOT NULL DEFAULT 'en' CHECK (interface_language IN ('de', 'en'));

-- Down Migration

ALTER TABLE tribeo.logins DROP COLUMN interface_language;
