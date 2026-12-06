CREATE TABLE stride_creation_operations (
  owner_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  attempt TEXT NOT NULL,
  added INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, operation_id)
);
--> statement-breakpoint
CREATE TABLE stride_nutrition_entries (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  details TEXT NOT NULL CHECK (json_valid(details) AND json_type(details) = 'object'),
  calories INTEGER NOT NULL CHECK (typeof(calories) = 'integer' AND calories BETWEEN 0 AND 20000),
  created_at INTEGER NOT NULL,
  operation_order INTEGER NOT NULL,
  entry_order INTEGER NOT NULL,
  PRIMARY KEY (owner_id, id)
);
--> statement-breakpoint
CREATE INDEX stride_nutrition_entries_owner_day ON stride_nutrition_entries (owner_id, day);
--> statement-breakpoint
CREATE TABLE workout_days (
  owner_id TEXT NOT NULL,
  day TEXT NOT NULL,
  plan TEXT CHECK (plan IS NULL OR (json_valid(plan) AND json_type(plan) = 'object')),
  result TEXT CHECK (result IS NULL OR (json_valid(result) AND json_type(result) = 'object')),
  PRIMARY KEY (owner_id, day),
  CHECK (plan IS NOT NULL OR result IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE workout_exercises (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (owner_id, id)
);
--> statement-breakpoint
CREATE TABLE stride_nutrition_products (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data)),
  PRIMARY KEY (owner_id, id)
);
--> statement-breakpoint
CREATE TABLE stride_nutrition_recipes (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data)),
  PRIMARY KEY (owner_id, id)
);
--> statement-breakpoint
CREATE TABLE nutrition_goals (
  owner_id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data))
);
--> statement-breakpoint
CREATE VIEW stride_activity_entries AS
SELECT owner_id, id, 'food' AS kind, day, name, calories AS amount, created_at, operation_order, entry_order, details
FROM stride_nutrition_entries
UNION ALL
SELECT owner_id, day AS id, 'workout' AS kind, day, 'Workout' AS name,
  COALESCE(json_extract(result, '$.duration_minutes'), 0) AS amount,
  unixepoch(day) AS created_at, 0 AS operation_order, 0 AS entry_order, NULL AS details
FROM workout_days WHERE json_extract(result, '$.status') IN ('completed', 'partial');
