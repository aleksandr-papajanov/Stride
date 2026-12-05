import { creationLog } from '../../platform/storage/creation-log.mjs';

const columns = "id, 'workout' AS kind, day, name, duration_minutes AS amount";

export function insertSessions(db, { owner, operationId, attempt, payload }) {
  return db.prepare(`
    INSERT INTO workout_sessions (owner_id, id, day, name, duration_minutes, created_at, operation_order, entry_order)
    SELECT o.owner_id, json_extract(i.value, '$.id'), json_extract(i.value, '$.day'),
      json_extract(i.value, '$.name'), json_extract(i.value, '$.amount'), o.created_at, o.rowid, CAST(i.key AS INTEGER)
    FROM creation_operations AS o, json_each(?) AS i
    WHERE o.owner_id = ? AND o.operation_id = ? AND o.attempt = ? AND o.added > 0
      AND json_extract(i.value, '$.kind') = 'workout'
  `).bind(payload, owner, operationId, attempt);
}

export function workoutRepository(db, owner) {
  return {
    async list(from, to) {
      const byDay = from === undefined ? '' : ' AND day BETWEEN ? AND ?';
      const params = from === undefined ? [owner] : [owner, from, to];
      const { results } = await db.prepare(
        'SELECT ' + columns + ' FROM workout_sessions WHERE owner_id = ?' + byDay +
          ' ORDER BY created_at, operation_order, entry_order, id'
      ).bind(...params).all();
      return results;
    },
    get(id) {
      return db.prepare('SELECT ' + columns + ' FROM workout_sessions WHERE owner_id = ? AND id = ?')
        .bind(owner, id).first();
    },
    update(id, { day, name, amount }) {
      return db.prepare(
        'UPDATE workout_sessions SET day = ?, name = ?, duration_minutes = ? WHERE owner_id = ? AND id = ? RETURNING ' +
          columns
      ).bind(day, name, amount, owner, id).first();
    },
    remove(id) {
      return db.prepare('DELETE FROM workout_sessions WHERE owner_id = ? AND id = ?').bind(owner, id).run();
    },
    recordCreation: creationLog(db, owner, [insertSessions], 'activity_entries', ['kind', 'day', 'name', 'amount']),
  };
}
