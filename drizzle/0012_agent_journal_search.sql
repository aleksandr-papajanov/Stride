CREATE VIRTUAL TABLE agent_tasks_search USING fts5(title, summary, content='agent_tasks', tokenize='unicode61');
--> statement-breakpoint
CREATE TRIGGER agent_tasks_search_insert AFTER INSERT ON agent_tasks BEGIN
  INSERT INTO agent_tasks_search(rowid, title, summary) VALUES (new.rowid, new.title, new.summary);
END;
--> statement-breakpoint
CREATE TRIGGER agent_tasks_search_update AFTER UPDATE OF title, summary ON agent_tasks BEGIN
  INSERT INTO agent_tasks_search(agent_tasks_search, rowid, title, summary) VALUES ('delete', old.rowid, old.title, old.summary);
  INSERT INTO agent_tasks_search(rowid, title, summary) VALUES (new.rowid, new.title, new.summary);
END;
--> statement-breakpoint
CREATE TRIGGER agent_tasks_search_delete AFTER DELETE ON agent_tasks BEGIN
  INSERT INTO agent_tasks_search(agent_tasks_search, rowid, title, summary) VALUES ('delete', old.rowid, old.title, old.summary);
END;
--> statement-breakpoint
INSERT INTO agent_tasks_search(agent_tasks_search) VALUES ('rebuild');
