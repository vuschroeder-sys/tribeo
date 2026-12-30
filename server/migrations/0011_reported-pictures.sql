-- Up Migration

-- Where the picture of a reported Event is kept once the Event does not use it any more: among the Users' photos,
-- which only the core can read. Before that, the Report shows the Event's own picture.
ALTER TABLE tribeo.reports ADD COLUMN kept_image_path text;
CREATE INDEX reports_image ON tribeo.reports ((event_as_reported ->> 'imagePath'));
CREATE INDEX reports_kept_image ON tribeo.reports (kept_image_path);

-- Down Migration

DROP INDEX tribeo.reports_image;
ALTER TABLE tribeo.reports DROP COLUMN kept_image_path;
