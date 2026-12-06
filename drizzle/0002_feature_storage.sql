ALTER TABLE journal_operations ADD COLUMN created_at INTEGER;
--> statement-breakpoint
CREATE TABLE nutrition_entries (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  calories INTEGER NOT NULL CHECK (typeof(calories) = 'integer' AND calories BETWEEN 0 AND 20000),
  created_at INTEGER NOT NULL,
  operation_order INTEGER NOT NULL,
  entry_order INTEGER NOT NULL,
  PRIMARY KEY (owner_id, id)
);
--> statement-breakpoint
CREATE INDEX nutrition_entries_owner_day ON nutrition_entries (owner_id, day);
--> statement-breakpoint
CREATE TABLE workout_sessions (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (typeof(duration_minutes) = 'integer' AND duration_minutes BETWEEN 1 AND 1440),
  created_at INTEGER NOT NULL,
  operation_order INTEGER NOT NULL,
  entry_order INTEGER NOT NULL,
  PRIMARY KEY (owner_id, id)
);
--> statement-breakpoint
CREATE INDEX workout_sessions_owner_day ON workout_sessions (owner_id, day);
--> statement-breakpoint
CREATE VIEW activity_entries AS
SELECT owner_id, id, 'food' AS kind, day, name, calories AS amount, created_at, operation_order, entry_order
FROM nutrition_entries
UNION ALL
SELECT owner_id, id, 'workout' AS kind, day, name, duration_minutes AS amount, created_at, operation_order, entry_order
FROM workout_sessions
UNION ALL
SELECT owner_id, id, kind, day, name, amount, created_at, 0 AS operation_order, rowid AS entry_order
FROM journal_entries;
