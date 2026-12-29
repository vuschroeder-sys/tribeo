-- Up Migration

-- The town list comes from GeoNames (see README.md). Its id lets the list be loaded again
-- without breaking the Users who picked a town; the population puts the likelier town first.
ALTER TABLE tribeo.towns
  ADD COLUMN geonames_id integer UNIQUE,
  ADD COLUMN population  integer NOT NULL DEFAULT 0 CHECK (population >= 0);

-- One spelling for comparing town names: "MÜNCHEN", "München" and "Muenchen" become "muenchen".
-- The collation is named because a plain lower() skips umlauts in some databases.
CREATE FUNCTION tribeo.fold_town_name(name text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
  RETURN replace(replace(replace(replace(lower(btrim(name) COLLATE "de-x-icu"), 'ä', 'ae'), 'ö', 'oe'), 'ü', 'ue'), 'ß', 'ss');

DROP INDEX tribeo.towns_name;
CREATE INDEX towns_name ON tribeo.towns (tribeo.fold_town_name(name) text_pattern_ops);

-- Down Migration

DROP INDEX tribeo.towns_name;
CREATE INDEX towns_name ON tribeo.towns (lower(name) text_pattern_ops);
DROP FUNCTION tribeo.fold_town_name(text);
ALTER TABLE tribeo.towns DROP COLUMN geonames_id, DROP COLUMN population;
