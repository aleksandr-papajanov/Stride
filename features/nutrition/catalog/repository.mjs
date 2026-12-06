import { and, eq, inArray, sql } from 'drizzle-orm';
import { nutritionProducts, nutritionRecipes } from './schema.mjs';

function decode(row) {
  return row && { id: row.id, ...row.data };
}

function openCatalogTable(orm, owner, table) {
  const owned = eq(table.ownerId, owner);
  const ownedId = (id) => and(owned, eq(table.id, id));
  const columns = { id: table.id, data: table.data };

  return {
    async list() {
      const rows = await orm.select(columns).from(table).where(owned)
        .orderBy(sql`json_extract(${table.data}, '$.name') COLLATE NOCASE`, table.id).all();
      return rows.map(decode);
    },
    async index(ids) {
      if (!ids.length) return new Map();
      const rows = await orm.select(columns).from(table).where(and(owned, inArray(table.id, ids))).all();
      return new Map(rows.map((row) => [row.id, decode(row)]));
    },
    async get(id) {
      return decode(await orm.select(columns).from(table).where(ownedId(id)).get());
    },
    async insert(data) {
      const id = crypto.randomUUID();
      await orm.insert(table).values({ ownerId: owner, id, data }).run();
      return { id, ...data };
    },
    async update(id, data) {
      return decode(await orm.update(table).set({ data }).where(ownedId(id)).returning(columns).get());
    },
    remove(id) {
      return orm.delete(table).where(ownedId(id)).run();
    },
  };
}

export function nutritionCatalog(orm, owner) {
  return {
    products: openCatalogTable(orm, owner, nutritionProducts),
    recipes: openCatalogTable(orm, owner, nutritionRecipes),
  };
}
