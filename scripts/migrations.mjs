import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL('../drizzle/' + file, import.meta.url), 'utf8');
const metadata = JSON.parse(read('meta/_journal.json'));

export const migrations = metadata.entries.map(({ tag }) => ({ tag, sql: read(tag + '.sql') }));

export function statements({ sql }) {
  return sql.split('--> statement-breakpoint').map((statement) => statement.trim()).filter(Boolean);
}
