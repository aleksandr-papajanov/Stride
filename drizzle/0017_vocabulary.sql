CREATE TABLE vocabulary_decks (
  owner TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (owner, id)
);
--> statement-breakpoint
CREATE TABLE vocabulary_words (
  owner TEXT NOT NULL,
  id TEXT NOT NULL,
  deck_id TEXT NOT NULL,
  term TEXT NOT NULL,
  term_key TEXT NOT NULL,
  translation TEXT NOT NULL,
  search_text TEXT NOT NULL,
  examples TEXT NOT NULL,
  due_at INTEGER NOT NULL,
  interval_minutes INTEGER NOT NULL DEFAULT 0,
  review_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (owner, id),
  UNIQUE (owner, deck_id, term_key),
  FOREIGN KEY (owner, deck_id) REFERENCES vocabulary_decks (owner, id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX vocabulary_words_due ON vocabulary_words (owner, deck_id, due_at, id);
