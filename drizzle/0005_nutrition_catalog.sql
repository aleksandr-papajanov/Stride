ALTER TABLE nutrition_entries ADD COLUMN details TEXT;
--> statement-breakpoint
ALTER TABLE creation_operations ADD COLUMN request_fingerprint TEXT;
--> statement-breakpoint
CREATE TABLE nutrition_products (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data)),
  PRIMARY KEY (owner_id, id)
);
--> statement-breakpoint
CREATE TABLE nutrition_recipes (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data)),
  PRIMARY KEY (owner_id, id)
);
