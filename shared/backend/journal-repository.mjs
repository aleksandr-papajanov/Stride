const fields = 'id, kind, day, name, amount';

export function journalRepository(db, owner, kind) {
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
        'UPDATE journal_entries SET kind = ?, day = ?, name = ?, amount = ? WHERE owner_id = ?' +
          filter + ' AND id = ? RETURNING ' + fields
      ).bind(entry.kind, entry.day, entry.name, entry.amount, ...scope, id).first();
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
  ).bind(owner, id, entry.kind, entry.day, entry.name, entry.amount);
}
