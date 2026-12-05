export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const fields = 'id, kind, day, name, amount';

export function validDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

export function validEntry(entry) {
  if (!entry || !['food', 'workout'].includes(entry.kind) || !validDay(entry.day)) return false;
  const isFood = entry.kind === 'food';
  return typeof entry.name === 'string' && entry.name.trim().length > 0 && entry.name.length <= 120
    && Number.isInteger(entry.amount) && entry.amount >= (isFood ? 0 : 1)
    && entry.amount <= (isFood ? 20000 : 1440);
}

export function openJournal(db, owner, kind) {
  const filter = kind ? ' AND kind = ?' : '';
  const scope = kind ? [owner, kind] : [owner];
  return {
    async list(day) {
      const byDay = day ? ' AND day = ?' : '';
      const parameters = day ? [...scope, day] : scope;
      const { results } = await db.prepare(
        'SELECT ' + fields + ' FROM journal_entries WHERE owner_id = ?' + filter + byDay + ' ORDER BY created_at, rowid'
      ).bind(...parameters).all();
      return results;
    },
    get(id) {
      return db.prepare('SELECT ' + fields + ' FROM journal_entries WHERE owner_id = ?' + filter + ' AND id = ?')
        .bind(...scope, id).first();
    },
    remove(id) {
      return db.prepare('DELETE FROM journal_entries WHERE owner_id = ?' + filter + ' AND id = ?')
        .bind(...scope, id).run();
    },
    update(id, entry) {
      return db.prepare(
        'UPDATE journal_entries SET kind = ?, day = ?, name = ?, amount = ? WHERE owner_id = ?' + filter + ' AND id = ?'
      ).bind(entry.kind, entry.day, entry.name.trim(), entry.amount, ...scope, id).run();
    },
    insert(id, entry) {
      return insertEntry(db, owner, id, entry).run();
    },
    async insertBatch(ids, entries) {
      const results = await db.batch(entries.map((entry, index) => insertEntry(db, owner, ids[index], entry)));
      return results.reduce((total, result) => total + result.meta.changes, 0);
    },
  };
}

function insertEntry(db, owner, id, entry) {
  return db.prepare(
    'INSERT INTO journal_entries (owner_id, id, kind, day, name, amount) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(owner_id, id) DO NOTHING'
  ).bind(owner, id, entry.kind, entry.day, entry.name.trim(), entry.amount);
}
