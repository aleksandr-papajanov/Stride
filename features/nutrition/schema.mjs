import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const nutritionEntries = sqliteTable('stride_nutrition_entries', {
  ownerId: text('owner_id').notNull(),
  id: text('id').notNull(),
  day: text('day').notNull(),
  name: text('name').notNull(),
  calories: integer('calories').notNull(),
  createdAt: integer('created_at').notNull(),
  operationOrder: integer('operation_order').notNull(),
  entryOrder: integer('entry_order').notNull(),
  details: text('details').notNull(),
}, (table) => [primaryKey({ columns: [table.ownerId, table.id] })]);
