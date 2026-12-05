import { creationLog } from '../../platform/storage/creation-log.mjs';
import { mealKind } from '../nutrition/contract.mjs';
import { insertMeals, unpackMeal } from '../nutrition/repository.mjs';
import { insertSessions } from '../workouts/repository.mjs';

const select = `
  SELECT a.id, a.kind, a.day, a.name, a.amount, n.details
  FROM activity_entries AS a
  LEFT JOIN nutrition_entries AS n ON n.owner_id = a.owner_id AND n.id = a.id AND a.kind = 'food'
  WHERE a.owner_id = ?
`;

export function overviewRepository(db, owner) {
  return {
    async list(from, to) {
      const byDay = from === undefined ? '' : ' AND a.day BETWEEN ? AND ?';
      const params = from === undefined ? [owner] : [owner, from, to];
      const { results } = await db.prepare(select + byDay + ' ORDER BY a.created_at, a.operation_order, a.entry_order, a.id')
        .bind(...params).all();
      return results.map(unpackMeal);
    },
    async get(id) {
      return unpackMeal(await db.prepare(select + ' AND a.id = ?').bind(owner, id).first());
    },
    async update(id, entry) {
      const isMeal = entry.kind === mealKind;
      const target = isMeal ? 'nutrition_entries' : 'workout_sessions';
      const source = isMeal ? 'workout_sessions' : 'nutrition_entries';
      const amount = isMeal ? 'calories' : 'duration_minutes';
      const extraValue = isMeal ? [entry.details ? JSON.stringify(entry.details) : null] : [];
      const [write] = await db.batch([
        db.prepare(`
          INSERT INTO ${target} (owner_id, id, day, name, ${amount}, created_at, operation_order, entry_order${isMeal ? ', details' : ''})
          SELECT owner_id, id, ?, ?, ?, created_at, operation_order, entry_order${isMeal ? ', ?' : ''}
          FROM activity_entries WHERE owner_id = ? AND id = ?
          ON CONFLICT(owner_id, id) DO UPDATE SET day = excluded.day, name = excluded.name, ${amount} = excluded.${amount}
          ${isMeal ? ', details = excluded.details' : ''}
          RETURNING id, day, name, ${amount} AS amount${isMeal ? ', details' : ''}
        `).bind(entry.day, entry.name, entry.amount, ...extraValue, owner, id),
        db.prepare(`
          DELETE FROM ${source} WHERE owner_id = ? AND id = ?
            AND EXISTS (SELECT 1 FROM ${target} WHERE owner_id = ? AND id = ?)
        `).bind(owner, id, owner, id),
      ]);
      const saved = unpackMeal(write.results[0]);
      return saved && { ...saved, kind: entry.kind };
    },
    async remove(id) {
      await db.batch([
        db.prepare('DELETE FROM nutrition_entries WHERE owner_id = ? AND id = ?').bind(owner, id),
        db.prepare('DELETE FROM workout_sessions WHERE owner_id = ? AND id = ?').bind(owner, id),
      ]);
    },
    recordCreation: creationLog(db, owner, [insertMeals, insertSessions], 'activity_entries', ['kind', 'day', 'name', 'amount']),
  };
}
