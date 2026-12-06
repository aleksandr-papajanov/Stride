import { primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

function catalogTable(name) {
  return sqliteTable(name, {
    ownerId: text('owner_id').notNull(),
    id: text('id').notNull(),
    data: text('data', { mode: 'json' }).notNull(),
  }, (table) => [primaryKey({ columns: [table.ownerId, table.id] })]);
}

export const nutritionProducts = catalogTable('nutrition_products');
export const nutritionRecipes = catalogTable('nutrition_recipes');
