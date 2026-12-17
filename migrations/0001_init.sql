-- PhD & Postdoc Sweden — initial schema.
-- jobs: one row per official university vacancy (PhD or postdoc only).
-- alerts: stored notify-list preferences from the public form (no mail sending wired yet).

CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,
  source_id TEXT NOT NULL,
  title TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('phd', 'postdoc')),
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

CREATE INDEX IF NOT EXISTS idx_jobs_deadline ON jobs (deadline);
CREATE INDEX IF NOT EXISTS idx_jobs_type_deadline ON jobs (type, deadline);
CREATE INDEX IF NOT EXISTS idx_jobs_university ON jobs (university);

CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  type_pref TEXT NOT NULL DEFAULT 'all',
  field_pref TEXT NOT NULL DEFAULT '',
  city_pref TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_alerts_email_created ON alerts (email, created_at);
