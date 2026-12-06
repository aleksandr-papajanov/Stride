CREATE TABLE journal_operations (
  owner_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  attempt TEXT NOT NULL,
  added INTEGER NOT NULL,
  PRIMARY KEY (owner_id, operation_id)
);
--> statement-breakpoint
CREATE INDEX journal_entries_owner_day ON journal_entries (owner_id, day);
