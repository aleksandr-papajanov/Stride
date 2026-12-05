import { creationLog } from '../../platform/storage/creation-log.mjs';

const columns = "id, 'food' AS kind, day, name, calories AS amount, details";

export function unpackMeal(row) {
  if (!row) return row;
  const { details, ...entry } = row;
  return details ? { ...entry, details: JSON.parse(details) } : entry;
}

export function insertMeals(db, { owner, operationId, attempt, payload }) {
  return db.prepare(`
    INSERT INTO nutrition_entries (owner_id, id, day, name, calories, created_at, operation_order, entry_order, details)
    SELECT o.owner_id, json_extract(i.value, '$.id'), json_extract(i.value, '$.day'),
      json_extract(i.value, '$.name'), json_extract(i.value, '$.amount'), o.created_at, o.rowid,
      CAST(i.key AS INTEGER), json_extract(i.value, '$.details')
    FROM creation_operations AS o, json_each(?) AS i
    WHERE o.owner_id = ? AND o.operation_id = ? AND o.attempt = ? AND o.added > 0
      AND json_extract(i.value, '$.kind') = 'food'
  `).bind(payload, owner, operationId, attempt);
}

export function mealRepository(db, owner) {
  return {
    async list(from, to) {
      const byDay = from === undefined ? '' : ' AND day BETWEEN ? AND ?';
      const params = from === undefined ? [owner] : [owner, from, to];
      const { results } = await db.prepare(
        'SELECT ' + columns + ' FROM nutrition_entries WHERE owner_id = ?' + byDay +
          ' ORDER BY created_at, operation_order, entry_order, id'
      ).bind(...params).all();
      return results.map(unpackMeal);
    },
    async get(id) {
      return unpackMeal(await db.prepare('SELECT ' + columns + ' FROM nutrition_entries WHERE owner_id = ? AND id = ?')
        .bind(owner, id).first());
    },
    async update(id, { day, name, amount, details }) {
      return unpackMeal(await db.prepare(
        'UPDATE nutrition_entries SET day = ?, name = ?, calories = ?, details = ? WHERE owner_id = ? AND id = ? RETURNING ' +
          columns
      ).bind(day, name, amount, details ? JSON.stringify(details) : null, owner, id).first());
    },
    remove(id) {
      return db.prepare('DELETE FROM nutrition_entries WHERE owner_id = ? AND id = ?').bind(owner, id).run();
    },
    recordCreation: creationLog(db, owner, [insertMeals], 'activity_entries', ['kind', 'day', 'name', 'amount']),
  };
}
