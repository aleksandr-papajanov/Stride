import { unpackMeal } from '../nutrition/repository.mjs';

export function overviewRepository(db, owner) {
  return {
    async list(from, to) {
      const byDay = from === undefined ? '' : ' AND day BETWEEN ? AND ?';
      const params = from === undefined ? [owner] : [owner, from, to];
      const { results } = await db.prepare(`
        SELECT id, kind, day, name, amount, details
        FROM stride_activity_entries WHERE owner_id = ?${byDay}
        ORDER BY day, created_at, operation_order, entry_order, id
      `).bind(...params).all();
      return results.map(unpackMeal);
    },
  };
}
