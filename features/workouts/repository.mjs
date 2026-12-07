import { HttpError } from '../../platform/http.mjs';
import { listPage, listPageSize } from '../../platform/list-query.mjs';

function unpack(row) {
  return row && {
    day: row.day,
    plan: JSON.parse(row.plan),
    result: JSON.parse(row.result),
  };
}

export function workoutRepository(db, owner) {
  const readDay = (day) => db.prepare('SELECT day, plan, result FROM workout_days WHERE owner_id = ? AND day = ?')
    .bind(owner, day).first();

  return {
    async list(from, to) {
      const { results } = await db.prepare(
        'SELECT day, plan, result FROM workout_days WHERE owner_id = ? AND day BETWEEN ? AND ? ORDER BY day'
      ).bind(owner, from, to).all();
      return results.map(unpack);
    },
    async get(day) {
      return unpack(await readDay(day));
    },
    async page({ from, to, status, search, page }) {
      const { results } = await db.prepare(`
        SELECT day, plan, result FROM workout_days
        WHERE owner_id = ? AND (? = '' OR day >= ?) AND (? = '' OR day <= ?)
          AND (? = '' OR coalesce(json_extract(result, '$.status'), 'planned') = ?)
          ${search ? "AND day IN (SELECT record_id FROM record_search WHERE body MATCH ? AND owner_id = ? AND kind = 'workout')" : ''}
        ORDER BY day DESC LIMIT ? OFFSET ?
      `).bind(owner, from, from, to, to, status, status, ...search ? [search, owner] : [],
        listPageSize + 1, (page - 1) * listPageSize).all();
      return listPage(results.map(unpack), page);
    },
    async move(day, to) {
      if (day === to) return unpack(await readDay(day));
      const moved = await db.prepare(`
        UPDATE workout_days SET day = ?
        WHERE owner_id = ? AND day = ? AND NOT EXISTS (
          SELECT 1 FROM workout_days WHERE owner_id = ? AND day = ?
        ) RETURNING day, plan, result
      `).bind(to, owner, day, owner, to).first();
      if (!moved && await readDay(day)) {
        throw new HttpError(409, 'conflict', 'The destination day already has a workout.');
      }
      return unpack(moved);
    },
    async nextPlan(day) {
      return unpack(await db.prepare(`
        SELECT day, plan, result FROM workout_days
        WHERE owner_id = ? AND day > ? AND plan IS NOT NULL AND result IS NULL
        ORDER BY day LIMIT 1
      `).bind(owner, day).first());
    },
    async changeResult(day, update) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const row = await readDay(day);
        const previous = unpack(row);
        const next = update(previous);
        if (next === previous.result) return previous;
        const saved = await db.prepare(`
          UPDATE workout_days SET result = ?
          WHERE owner_id = ? AND day = ? AND plan IS ? AND result IS ?
          RETURNING day, plan, result
        `).bind(JSON.stringify(next), owner, day, row.plan, row.result).first();
        if (saved) return unpack(saved);
      }
      throw new HttpError(409, 'conflict', 'The workout changed. Refresh and try again.');
    },
    async save(day, part, data) {
      const column = part === 'plan' ? 'plan' : 'result';
      const row = await db.prepare(`
        INSERT INTO workout_days (owner_id, day, ${column}) VALUES (?, ?, ?)
        ON CONFLICT (owner_id, day) DO UPDATE SET ${column} = excluded.${column}
        RETURNING day, plan, result
      `).bind(owner, day, JSON.stringify(data)).first();
      return unpack(row);
    },
    remove(day) {
      return db.prepare('DELETE FROM workout_days WHERE owner_id = ? AND day = ?').bind(owner, day).run();
    },
    async listExercises() {
      const { results } = await db.prepare(
        'SELECT id, name, format FROM workout_exercises WHERE owner_id = ? ORDER BY name COLLATE NOCASE, id'
      ).bind(owner).all();
      return results;
    },
    async exercisesByIds(ids) {
      if (!ids.length) return [];
      const { results } = await db.prepare(`
        SELECT id, name, format FROM workout_exercises
        WHERE owner_id = ? AND id IN (SELECT value FROM json_each(?))
      `).bind(owner, JSON.stringify(ids)).all();
      return results;
    },
    async exercisePage({ format, search, page }) {
      const { results } = await db.prepare(`
        SELECT id, name, format FROM workout_exercises
        WHERE owner_id = ? AND (? = '' OR format = ?)
          ${search ? "AND id IN (SELECT record_id FROM record_search WHERE body MATCH ? AND owner_id = ? AND kind = 'exercise')" : ''}
        ORDER BY name COLLATE NOCASE, id LIMIT ? OFFSET ?
      `).bind(owner, format, format, ...search ? [search, owner] : [], listPageSize + 1, (page - 1) * listPageSize).all();
      return listPage(results, page);
    },
    exercise(id) {
      return db.prepare('SELECT id, name, format FROM workout_exercises WHERE owner_id = ? AND id = ?').bind(owner, id).first();
    },
    addExercise(name, format) {
      return db.prepare('INSERT INTO workout_exercises (owner_id, id, name, format) VALUES (?, ?, ?, ?) RETURNING id, name, format')
        .bind(owner, crypto.randomUUID(), name, format).first();
    },
    editExercise(id, name, format) {
      return db.prepare('UPDATE workout_exercises SET name = ?, format = COALESCE(?, format) WHERE owner_id = ? AND id = ? RETURNING id, name, format')
        .bind(name, format, owner, id).first();
    },
    removeExercise(id) {
      return db.prepare('DELETE FROM workout_exercises WHERE owner_id = ? AND id = ?').bind(owner, id).run();
    },
  };
}
