-- Up Migration

-- A sexually explicit photo (genitals or a sexual act) is a ground for deleting a Login. Any other photo that is
-- not allowed is removed alone, with a Statement of its own; the account stays.
ALTER TABLE tribeo.statements
  DROP CONSTRAINT statements_ground_check, DROP CONSTRAINT statements_kind_check,
  DROP CONSTRAINT statements_check, DROP CONSTRAINT statements_check1,
  ADD CONSTRAINT statements_ground_check CHECK (ground IN ('criminal_conduct', 'under_18', 'false_identity', 'explicit_photo')),
  ADD CONSTRAINT statements_kind_check CHECK (kind IN ('login', 'event', 'occurrence', 'photo')),
  ADD CONSTRAINT statements_about_a_person CHECK (
    (kind IN ('login', 'photo')) = (login_id IS NOT NULL) AND (kind = 'login') = (ground IS NOT NULL)),
  ADD CONSTRAINT statements_about_an_event CHECK (
    (kind IN ('login', 'photo')) = (event_id IS NULL) AND (kind IN ('login', 'photo')) = (event_title IS NULL));

-- Down Migration

DELETE FROM tribeo.statements WHERE kind = 'photo' OR ground = 'explicit_photo';
ALTER TABLE tribeo.statements
  DROP CONSTRAINT statements_ground_check, DROP CONSTRAINT statements_kind_check,
  DROP CONSTRAINT statements_about_a_person, DROP CONSTRAINT statements_about_an_event,
  ADD CONSTRAINT statements_ground_check CHECK (ground IN ('criminal_conduct', 'under_18', 'false_identity')),
  ADD CONSTRAINT statements_kind_check CHECK (kind IN ('login', 'event', 'occurrence')),
  ADD CONSTRAINT statements_check CHECK ((kind = 'login') = (login_id IS NOT NULL) AND (kind = 'login') = (ground IS NOT NULL)),
  ADD CONSTRAINT statements_check1 CHECK ((kind = 'login') = (event_id IS NULL) AND (kind = 'login') = (event_title IS NULL));
