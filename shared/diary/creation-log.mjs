export function creationLog(db, owner, insertRows) {
  return async (operationId, fingerprint, payload, count) => {
    const attempt = crypto.randomUUID();
    // Entries from before the operation log can only be matched by their existing rows.
    const claim = db.prepare(`
      WITH previous AS (
        SELECT count(*) AS found, count(*) FILTER (WHERE
          e.kind <> json_extract(i.value, '$.kind') OR e.day <> json_extract(i.value, '$.day')
          OR e.name <> json_extract(i.value, '$.name') OR e.amount <> json_extract(i.value, '$.amount')
        ) AS different
        FROM json_each(?) AS i JOIN activity_entries AS e
          ON e.owner_id = ? AND e.id = json_extract(i.value, '$.id')
      )
      INSERT INTO journal_operations (owner_id, operation_id, fingerprint, attempt, added, created_at)
      SELECT ?, ?, ?, ?, ? - found, unixepoch() FROM previous WHERE different = 0 AND found IN (0, ?)
      ON CONFLICT(owner_id, operation_id) DO NOTHING
    `).bind(payload, owner, owner, operationId, fingerprint, attempt, count, count);
    const find = db.prepare(
      'SELECT fingerprint, attempt, added FROM journal_operations WHERE owner_id = ? AND operation_id = ?'
    ).bind(owner, operationId);
    const writes = insertRows.map((insert) => insert(db, { owner, operationId, attempt, payload }));
    const results = await db.batch([claim, ...writes, find]);
    const operation = results.at(-1).results[0];
    return { operation, applied: operation?.attempt === attempt };
  };
}
