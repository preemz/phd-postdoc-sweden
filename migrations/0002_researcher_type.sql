-- Allow 'researcher' as a position type (researcher / forskare, research
-- assistant / forskningsassistent, research fellow, staff scientist …).
-- SQLite cannot change a CHECK constraint in place, so the jobs table is
-- rebuilt with the wider constraint and every existing row is copied over.

CREATE TABLE jobs_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,
  source_id TEXT NOT NULL,
  title TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('phd', 'postdoc', 'researcher')),
  university TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  field TEXT NOT NULL DEFAULT 'Interdisciplinary',
  deadline TEXT NOT NULL,
  published_on TEXT,
  reference_no TEXT,
  apply_url TEXT NOT NULL,
  source_url TEXT NOT NULL,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  UNIQUE (source, source_id)
);

INSERT INTO jobs_new (id, slug, source, source_id, title, type, university, department, city, field, deadline, published_on, reference_no, apply_url, source_url, first_seen, last_seen)
SELECT id, slug, source, source_id, title, type, university, department, city, field, deadline, published_on, reference_no, apply_url, source_url, first_seen, last_seen
FROM jobs;

DROP TABLE jobs;
ALTER TABLE jobs_new RENAME TO jobs;

CREATE INDEX IF NOT EXISTS idx_jobs_deadline ON jobs (deadline);
CREATE INDEX IF NOT EXISTS idx_jobs_type_deadline ON jobs (type, deadline);
CREATE INDEX IF NOT EXISTS idx_jobs_university ON jobs (university);
