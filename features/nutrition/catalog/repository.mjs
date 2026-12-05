function decode(row) {
  return row && { id: row.id, ...JSON.parse(row.data) };
}

function openCatalogTable(db, owner, table) {
  return {
    async list() {
      const { results } = await db.prepare(
        'SELECT id, data FROM ' + table + " WHERE owner_id = ? ORDER BY json_extract(data, '$.name') COLLATE NOCASE, id"
      ).bind(owner).all();
      return results.map(decode);
    },
    async index(ids) {
      if (!ids.length) return new Map();
      const { results } = await db.prepare(
        'SELECT id, data FROM ' + table + ' WHERE owner_id = ? AND id IN (SELECT value FROM json_each(?))'
      ).bind(owner, JSON.stringify(ids)).all();
      return new Map(results.map((row) => [row.id, decode(row)]));
    },
    async get(id) {
      return decode(await db.prepare('SELECT id, data FROM ' + table + ' WHERE owner_id = ? AND id = ?')
        .bind(owner, id).first());
    },
    async insert(data) {
      const id = crypto.randomUUID();
      await db.prepare('INSERT INTO ' + table + ' (owner_id, id, data) VALUES (?, ?, ?)')
        .bind(owner, id, JSON.stringify(data)).run();
      return { id, ...data };
    },
    async update(id, data) {
      return decode(await db.prepare('UPDATE ' + table + ' SET data = ? WHERE owner_id = ? AND id = ? RETURNING id, data')
        .bind(JSON.stringify(data), owner, id).first());
    },
    remove(id) {
      return db.prepare('DELETE FROM ' + table + ' WHERE owner_id = ? AND id = ?').bind(owner, id).run();
    },
  };
}

export function nutritionCatalog(db, owner) {
  return {
    products: openCatalogTable(db, owner, 'nutrition_products'),
    recipes: openCatalogTable(db, owner, 'nutrition_recipes'),
  };
}
