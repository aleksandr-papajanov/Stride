export function creationLog(db, owner, insertRows) {
  const find = (operationId) => db.prepare(
    'SELECT fingerprint, attempt, added FROM stride_creation_operations WHERE owner_id = ? AND operation_id = ?'
  ).bind(owner, operationId);

  async function record(operationId, fingerprint, payload, count) {
    const attempt = crypto.randomUUID();
    const claim = db.prepare(`
      INSERT INTO stride_creation_operations (owner_id, operation_id, fingerprint, attempt, added, created_at)
      SELECT ?, ?, ?, ?, ?, unixepoch()
      WHERE NOT EXISTS (
        SELECT 1 FROM json_each(?) AS item JOIN stride_activity_entries AS entry
          ON entry.owner_id = ? AND entry.id = json_extract(item.value, '$.id')
      )
      ON CONFLICT(owner_id, operation_id) DO NOTHING
    `).bind(owner, operationId, fingerprint, attempt, count, payload, owner);

    const writes = insertRows.map((insert) => insert(db, { owner, operationId, attempt, payload }));
    const results = await db.batch([claim, ...writes, find(operationId)]);
    const operation = results.at(-1).results[0];
    return { operation, applied: operation?.attempt === attempt };
  }
  return { record, find: (operationId) => find(operationId).first() };
}
