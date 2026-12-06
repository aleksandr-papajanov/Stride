CREATE TABLE agent_tasks (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  call_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (owner_id, id)
);
--> statement-breakpoint
CREATE INDEX agent_tasks_recent ON agent_tasks (owner_id, started_at DESC, id DESC) WHERE call_count > 0;
