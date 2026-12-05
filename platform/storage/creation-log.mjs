export function creationLog(db, owner, insertRows, existingEntries, comparedFields) {
  const differences = comparedFields.map((field) => "e." + field + " <> json_extract(i.value, '$." + field + "')").join(' OR ');
  const find = (operationId) => db.prepare(
    'SELECT fingerprint, attempt, added, request_fingerprint FROM creation_operations WHERE owner_id = ? AND operation_id = ?'
  ).bind(owner, operationId);

  async function record(operationId, fingerprint, payload, count, requestFingerprint = null) {
    const attempt = crypto.randomUUID();
    // Only the old request format can match entries that predate operation receipts.
    const claim = db.prepare(`
      WITH previous AS (
        SELECT count(*) AS found, count(*) FILTER (WHERE ${differences}) AS different
        FROM json_each(?) AS i JOIN ${existingEntries} AS e
          ON e.owner_id = ? AND e.id = json_extract(i.value, '$.id')
      )
      INSERT INTO creation_operations (owner_id, operation_id, fingerprint, attempt, added, created_at, request_fingerprint)
      SELECT ?, ?, ?, ?, ? - found, unixepoch(), ? FROM previous
      WHERE different = 0 AND (found = 0 OR (found = ? AND ? IS NULL))
      ON CONFLICT(owner_id, operation_id) DO NOTHING
    `).bind(payload, owner, owner, operationId, fingerprint, attempt, count, requestFingerprint, count, requestFingerprint);

    const writes = insertRows.map((insert) => insert(db, { owner, operationId, attempt, payload }));
    const results = await db.batch([claim, ...writes, find(operationId)]);
    const operation = results.at(-1).results[0];
    return { operation, applied: operation?.attempt === attempt };
  }
  return { record, find: (operationId) => find(operationId).first() };
}
