import { journalPageSize } from './contract.mjs';

export function journalRepository(db, owner) {
  return {
    async start(title) {
      return db.prepare(`
        INSERT INTO agent_tasks (owner_id, id, title, started_at)
        VALUES (?, ?, ?, unixepoch())
        RETURNING id AS task_id
      `).bind(owner, crypto.randomUUID(), title).first();
    },
    recordCall(id) {
      return db.prepare(`
        UPDATE agent_tasks SET call_count = call_count + 1
        WHERE owner_id = ? AND id = ? AND finished_at IS NULL
        RETURNING id
      `).bind(owner, id).first();
    },
    finish(id, summary) {
      return db.prepare(`
        UPDATE agent_tasks
        SET summary = ?, finished_at = COALESCE(finished_at, unixepoch())
        WHERE owner_id = ? AND id = ? AND (finished_at IS NULL OR summary = ?)
        RETURNING id AS task_id, summary, finished_at
      `).bind(summary, owner, id, summary).first();
    },
    async list({ page, sort, search, status, fromTimestamp, untilTimestamp }) {
      const direction = sort === 'oldest' ? 'ASC' : 'DESC';
      const searchFilter = search ? 'AND rowid IN (SELECT rowid FROM agent_tasks_search WHERE agent_tasks_search MATCH ?)' : '';
      const { results } = await db.prepare(`
        SELECT id, title, summary, started_at, finished_at
        FROM agent_tasks WHERE owner_id = ? AND call_count > 0
          AND (? = '' OR (finished_at IS NULL) = (? = 'in_progress'))
          AND (? IS NULL OR started_at >= ?) AND (? IS NULL OR started_at < ?)
          ${searchFilter}
        ORDER BY started_at ${direction}, id ${direction}
        LIMIT ? OFFSET ?
      `).bind(owner, status, status, fromTimestamp, fromTimestamp, untilTimestamp, untilTimestamp,
      ...(search ? [search] : []), journalPageSize + 1, (page - 1) * journalPageSize).all();
      return { entries: results.slice(0, journalPageSize), page, has_next: results.length > journalPageSize };
    },
  };
}
