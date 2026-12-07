import { and, between, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { listPage, listPageSize } from '../../platform/list-query.mjs';
import { creationLog } from '../../platform/storage/creation-log.mjs';
import { recordCreator } from '../../platform/storage/record-creation.mjs';
import { mealKind } from './contract.mjs';
import { nutritionEntries as meals } from './schema.mjs';

const columns = {
  id: meals.id,
  kind: sql`'food'`,
  day: meals.day,
  name: meals.name,
  amount: meals.calories,
  details: meals.details,
};

export function unpackMeal(row) {
  if (!row) return row;
  const { details, ...entry } = row;
  return details ? { ...entry, details: JSON.parse(details) } : entry;
}

export function insertMeals(db, { owner, operationId, attempt, payload }) {
  return db.prepare(`
    INSERT INTO stride_nutrition_entries (owner_id, id, day, name, calories, created_at, operation_order, entry_order, details)
    SELECT o.owner_id, json_extract(i.value, '$.id'), json_extract(i.value, '$.day'),
      json_extract(i.value, '$.name'), json_extract(i.value, '$.amount'), o.created_at, o.rowid,
      CAST(i.key AS INTEGER), json_extract(i.value, '$.details')
    FROM stride_creation_operations AS o, json_each(?) AS i
    WHERE o.owner_id = ? AND o.operation_id = ? AND o.attempt = ? AND o.added > 0
      AND json_extract(i.value, '$.kind') = 'food'
  `).bind(payload, owner, operationId, attempt);
}

export function mealRepository(db, orm, owner, resolve) {
  const owned = eq(meals.ownerId, owner);
  const ownedId = (id) => and(owned, eq(meals.id, id));
  const get = async (id) => unpackMeal(await orm.select(columns).from(meals).where(ownedId(id)).get());
  const log = creationLog(db, owner, [insertMeals]);
  const create = recordCreator(log, mealKind, { resolve, get });

  return {
    async list(from, to) {
      const byDay = from === undefined ? undefined : between(meals.day, from, to);
      const rows = await orm.select(columns).from(meals).where(and(owned, byDay))
        .orderBy(meals.createdAt, meals.operationOrder, meals.entryOrder, meals.id).all();
      return rows.map(unpackMeal);
    },
    async page({ from, to, source, search, page }) {
      const rows = await orm.select(columns).from(meals).where(and(owned,
        from ? gte(meals.day, from) : undefined,
        to ? lte(meals.day, to) : undefined,
        source ? sql`coalesce(json_extract(${meals.details}, '$.source.type'), 'manual') = ${source}` : undefined,
        search ? inArray(meals.id, sql`(SELECT record_id FROM record_search
          WHERE body MATCH ${search} AND owner_id = ${owner} AND kind = 'meal')`) : undefined,
      )).orderBy(sql`${meals.day} DESC`, meals.createdAt, meals.operationOrder, meals.entryOrder, meals.id)
        .limit(listPageSize + 1).offset((page - 1) * listPageSize).all();
      return listPage(rows.map(unpackMeal), page);
    },
    get,
    async move(id, day) {
      return unpackMeal(await orm.update(meals).set({ day }).where(ownedId(id)).returning(columns).get());
    },
    async update(id, { day, name, amount, details }) {
      const row = await orm.update(meals).set({
        day, name, calories: amount, details: JSON.stringify(details),
      }).where(ownedId(id)).returning(columns).get();
      return unpackMeal(row);
    },
    remove(id) {
      return orm.delete(meals).where(ownedId(id)).run();
    },
    ...create,
  };
}
