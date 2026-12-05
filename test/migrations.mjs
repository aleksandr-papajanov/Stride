import { migrations } from '../scripts/migrations.mjs';

export { statements } from '../scripts/migrations.mjs';

const cutover = migrations.findIndex(({ tag }) => tag === '0003_retire_legacy_entries');

export const beforeFeatureCutover = migrations.slice(0, cutover);
export const afterFeatureCutover = migrations.slice(cutover);

// Fixtures model a database created by the original schema.
export const legacyEntries = 'journal_entries';
export const legacyOperations = 'journal_operations';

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
