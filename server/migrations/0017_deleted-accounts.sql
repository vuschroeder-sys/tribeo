-- Up Migration

-- What somebody reads whose Report was closed because the reported person deleted the account.
ALTER TABLE tribeo.notices DROP CONSTRAINT notices_kind_check,
  ADD CONSTRAINT notices_kind_check CHECK (kind IN ('event_cancelled', 'report_resolved', 'reported_person_left'));

-- Down Migration

DELETE FROM tribeo.notices WHERE kind = 'reported_person_left';
ALTER TABLE tribeo.notices DROP CONSTRAINT notices_kind_check,
  ADD CONSTRAINT notices_kind_check CHECK (kind IN ('event_cancelled', 'report_resolved'));
