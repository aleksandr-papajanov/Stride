CREATE TABLE job_profiles (
  owner TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  locations TEXT NOT NULL,
  instructions TEXT NOT NULL,
  cv_text TEXT NOT NULL,
  cv_pdf TEXT,
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  PRIMARY KEY (owner, id)
);
--> statement-breakpoint
CREATE TABLE job_vacancies (
  owner TEXT NOT NULL,
  id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  title TEXT NOT NULL,
  employer TEXT NOT NULL,
  location TEXT NOT NULL,
  search_text TEXT NOT NULL,
  source_url TEXT NOT NULL,
  platsbanken_url TEXT,
  posted_on TEXT,
  deadline TEXT,
  notes TEXT NOT NULL,
  added_at TEXT NOT NULL,
  added_on TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'applied', 'rejected', 'dismissed')),
  removed_at TEXT,
  PRIMARY KEY (owner, id),
  FOREIGN KEY (owner, profile_id) REFERENCES job_profiles (owner, id),
  UNIQUE (owner, source_url),
  UNIQUE (owner, platsbanken_url)
);
--> statement-breakpoint
CREATE INDEX job_vacancies_history ON job_vacancies (owner, added_at DESC, id DESC);
