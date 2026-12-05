import { creationLog } from '../../shared/diary/creation-log.mjs';
import { mealKind } from '../nutrition/contract.mjs';
import { insertMeals } from '../nutrition/repository.mjs';
import { insertSessions } from '../workouts/repository.mjs';

const columns = 'id, kind, day, name, amount';

export function overviewRepository(db, owner) {
  return {
    async list(from, to) {
      const byDay = from === undefined ? '' : ' AND day BETWEEN ? AND ?';
      const params = from === undefined ? [owner] : [owner, from, to];
      const { results } = await db.prepare(
        'SELECT ' + columns + ' FROM activity_entries WHERE owner_id = ?' + byDay +
          ' ORDER BY created_at, operation_order, entry_order, id'
      ).bind(...params).all();
      return results;
    },
    get(id) {
      return db.prepare('SELECT ' + columns + ' FROM activity_entries WHERE owner_id = ? AND id = ?')
        .bind(owner, id).first();
    },
    async update(id, entry) {
      // The combined API can change the type of an existing entry and must keep its position.
      const isMeal = entry.kind === mealKind;
      const target = isMeal ? 'nutrition_entries' : 'workout_sessions';
      const source = isMeal ? 'workout_sessions' : 'nutrition_entries';
      const amount = isMeal ? 'calories' : 'duration_minutes';
      const [write] = await db.batch([
        db.prepare(`
          INSERT INTO ${target} (owner_id, id, day, name, ${amount}, created_at, operation_order, entry_order)
          SELECT owner_id, id, ?, ?, ?, created_at, operation_order, entry_order
          FROM activity_entries WHERE owner_id = ? AND id = ?
          ON CONFLICT(owner_id, id) DO UPDATE SET day = excluded.day, name = excluded.name, ${amount} = excluded.${amount}
          RETURNING id, day, name, ${amount} AS amount
        `).bind(entry.day, entry.name, entry.amount, owner, id),
        db.prepare(`
          DELETE FROM ${source} WHERE owner_id = ? AND id = ?
            AND EXISTS (SELECT 1 FROM ${target} WHERE owner_id = ? AND id = ?)
        `).bind(owner, id, owner, id),
      ]);
      const saved = write.results[0];
      return saved && { id: saved.id, kind: entry.kind, day: saved.day, name: saved.name, amount: saved.amount };
    },
    async remove(id) {
      await db.batch([
        db.prepare('DELETE FROM nutrition_entries WHERE owner_id = ? AND id = ?').bind(owner, id),
        db.prepare('DELETE FROM workout_sessions WHERE owner_id = ? AND id = ?').bind(owner, id),
      ]);
    },
    recordCreation: creationLog(db, owner, [insertMeals, insertSessions]),
  };
}
