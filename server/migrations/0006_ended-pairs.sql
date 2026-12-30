-- Up Migration

-- The note of an ended Pair says only who was paired with whom, no longer for which Intent:
-- withdrawing the consent to dating must leave no trace, and a gap only there would be one.
ALTER TABLE tribeo.pairs ALTER COLUMN intent DROP NOT NULL, ALTER COLUMN score DROP NOT NULL;
UPDATE tribeo.pairs SET intent = NULL, score = NULL WHERE ended_at IS NOT NULL;
ALTER TABLE tribeo.pairs ADD CONSTRAINT pairs_ended_without_intent CHECK (
  CASE WHEN ended_at IS NULL THEN intent IS NOT NULL AND score IS NOT NULL ELSE intent IS NULL AND score IS NULL END);

-- Answers about Dating are kept only while both consent.
DELETE FROM tribeo.pair_judgments j WHERE intent = 'dating'
  AND (SELECT count(*) FROM tribeo.dating_sections d WHERE d.user_id IN (j.user_id, j.candidate_id)) < 2;

-- Down Migration

DELETE FROM tribeo.pairs WHERE intent IS NULL;
ALTER TABLE tribeo.pairs DROP CONSTRAINT pairs_ended_without_intent,
  ALTER COLUMN intent SET NOT NULL, ALTER COLUMN score SET NOT NULL;
