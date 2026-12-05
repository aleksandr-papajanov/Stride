import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL('../drizzle/' + file, import.meta.url), 'utf8');
const journal = JSON.parse(read('meta/_journal.json'));
export const migrations = journal.entries.map(({ tag }) => ({
  tag,
  sql: read(tag + '.sql'),
}));

export function applySqliteMigration(db, { sql }) {
  db.exec('BEGIN');
  try {
    db.exec(sql);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function statements({ sql }) {
  return sql.split('--> statement-breakpoint').map((statement) => statement.trim()).filter(Boolean);
}
