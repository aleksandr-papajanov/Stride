import { and, eq, inArray, sql } from 'drizzle-orm';
import { listPage, listPageSize } from '../../../platform/list-query.mjs';
import { nutritionProducts, nutritionRecipes } from './schema.mjs';
import { catalogSearchLimit } from './contract.mjs';

function decode(row) {
  return row && { id: row.id, ...row.data };
}

function openCatalogTable(orm, owner, table, kind) {
  const owned = eq(table.ownerId, owner);
  const ownedId = (id) => and(owned, eq(table.id, id));
  const columns = { id: table.id, data: table.data };
  const name = sql`json_extract(${table.data}, '$.name')`;
  const unit = sql`json_extract(${table.data}, '$.unit')`;
  const verifiedValue = sql`coalesce(json_extract(${table.data}, '$.verified'), 0)`;
  const catalogOrder = sql`${name} COLLATE NOCASE`;
  const matches = (search) => inArray(table.id, sql`(SELECT item_id FROM nutrition_catalog_search
    WHERE name MATCH ${search} AND owner_id = ${owner} AND kind = ${kind})`);
  const summaries = {
    id: table.id,
    name,
    unit: unit.mapWith((value) => value ? JSON.parse(value) : null),
    verified: verifiedValue.mapWith(Boolean),
    per100: sql`json_extract(${table.data}, '$.per100')`.mapWith((value) => value ? JSON.parse(value) : null),
    nutrition: sql`json_extract(${table.data}, '$.nutrition')`.mapWith((value) => value ? JSON.parse(value) : null),
    yield_grams: sql`json_extract(${table.data}, '$.yield_grams')`,
  };

  return {
    async search(terms) {
      if (!terms) return [];
      return orm.select(summaries).from(table).where(and(owned, matches(terms)))
        .orderBy(catalogOrder, table.id)
        .limit(catalogSearchLimit).all();
    },
    async page({ search, hasUnit, verified, page }) {
      const rows = await orm.select(summaries).from(table).where(and(owned,
        search ? matches(search) : undefined,
        hasUnit ? sql`(${unit} IS NOT NULL) = ${Number(hasUnit === 'true')}` : undefined,
        verified ? sql`${verifiedValue} = ${Number(verified === 'true')}` : undefined,
      )).orderBy(catalogOrder, table.id).limit(listPageSize + 1).offset((page - 1) * listPageSize).all();
      return listPage(rows, page);
    },
    async list() {
      const rows = await orm.select(columns).from(table).where(owned)
        .orderBy(catalogOrder, table.id).all();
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
    products: openCatalogTable(orm, owner, nutritionProducts, 'product'),
    recipes: openCatalogTable(orm, owner, nutritionRecipes, 'recipe'),
  };
}
