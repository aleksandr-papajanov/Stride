INSERT INTO nutrition_entries (owner_id, id, day, name, calories, created_at, operation_order, entry_order)
SELECT owner_id, id, day, name, amount, created_at, 0, rowid
FROM journal_entries WHERE kind = 'food';
--> statement-breakpoint
INSERT INTO workout_sessions (owner_id, id, day, name, duration_minutes, created_at, operation_order, entry_order)
SELECT owner_id, id, day, name, amount, created_at, 0, rowid
FROM journal_entries WHERE kind = 'workout';
--> statement-breakpoint
CREATE TABLE legacy_transfer_check (failures INTEGER NOT NULL CHECK (failures = 0));
--> statement-breakpoint
INSERT INTO legacy_transfer_check
SELECT count(*) FROM (
  SELECT owner_id, id, kind, day, name, amount, created_at, rowid FROM journal_entries
  EXCEPT
  SELECT * FROM (
    SELECT owner_id, id, 'food', day, name, calories, created_at, entry_order
    FROM nutrition_entries WHERE operation_order = 0
    UNION ALL
    SELECT owner_id, id, 'workout', day, name, duration_minutes, created_at, entry_order
    FROM workout_sessions WHERE operation_order = 0
  )
);
--> statement-breakpoint
INSERT INTO legacy_transfer_check
SELECT count(*) FROM nutrition_entries AS meals
JOIN workout_sessions AS sessions USING (owner_id, id);
--> statement-breakpoint
DROP TABLE legacy_transfer_check;
--> statement-breakpoint
DROP VIEW activity_entries;
--> statement-breakpoint
DROP TABLE journal_entries;
--> statement-breakpoint
CREATE VIEW activity_entries AS
SELECT owner_id, id, 'food' AS kind, day, name, calories AS amount, created_at, operation_order, entry_order
FROM nutrition_entries
UNION ALL
SELECT owner_id, id, 'workout' AS kind, day, name, duration_minutes AS amount, created_at, operation_order, entry_order
FROM workout_sessions;
