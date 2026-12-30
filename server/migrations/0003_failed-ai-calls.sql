-- Up Migration

-- Failed calls may cost money too, and how often they fail is worth knowing.
ALTER TABLE tribeo.ai_calls
  ALTER COLUMN model DROP NOT NULL, -- NULL, like the tokens: the judge did not answer
  ALTER COLUMN input_tokens DROP NOT NULL,
  ADD COLUMN failure text, -- the kind of failure, such as "timeout"; NULL: it answered
  ADD CHECK (failure IS NOT NULL OR (model IS NOT NULL AND input_tokens IS NOT NULL));

-- Down Migration

DELETE FROM tribeo.ai_calls WHERE failure IS NOT NULL;
ALTER TABLE tribeo.ai_calls DROP COLUMN failure, ALTER COLUMN model SET NOT NULL, ALTER COLUMN input_tokens SET NOT NULL;
