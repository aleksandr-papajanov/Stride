import { apiTool, listTool } from '../../platform/mcp/api-tool.mjs';
import { datedBatchSchema, daySchema, listSchema, objectSchema } from '../../platform/mcp/schema.mjs';
import { mealBatchLimit, nutritionApiPath } from './contract.mjs';
import { itemTools, writes } from './mcp-item-tools.mjs';
import { idSchema, mealOptions, requiredFields } from './mcp-schemas.mjs';

const meal = { oneOf: mealOptions().map(({ properties, required }) =>
  requiredFields({ ...properties, day: daySchema }, [...required, 'day'])) };

export const mealTools = [
  listTool(nutritionApiPath, '/list', {
    name: 'nutrition_list_meals',
    title: 'Search meal entries',
    description: 'Lists 25 portions per page. Search by name and filter by source, one day or an inclusive date range. Use has_more to fetch the next page.',
    inputSchema: listSchema({
      day: daySchema, from: daySchema, to: daySchema,
      source: { type: 'string', enum: ['manual', 'product', 'recipe'] },
    }),
  }),
  apiTool(nutritionApiPath, {
    name: 'nutrition_move_meal', title: 'Move a meal to another day',
    description: 'Changes the date of a saved portion by ID. Preserves its saved source, amount and nutrition.',
    annotations: { ...writes, idempotentHint: true },
    inputSchema: objectSchema({ id: idSchema, day: daySchema }),
  }, (request, { id, day }) => request('/' + encodeURIComponent(id), 'PATCH', { day })),
  apiTool(nutritionApiPath, {
    name: 'nutrition_add_meals',
    title: 'Add meal entries',
    description: 'For a manual entry, supply grams and nutrition for the full portion. For a catalog entry, supply its type and ID, plus either grams or a count in its configured unit. ' +
      'Label estimates and clarify missing data. On retry, reuse the same batch_id.',
    annotations: { ...writes, idempotentHint: true },
    inputSchema: datedBatchSchema({ oneOf: mealOptions() }, mealBatchLimit),
  }, async (request, input) => {
    const { day, added, replayed } = await request('/batch', 'POST', input);
    return { day, added: replayed ? 0 : added, already_saved: replayed ? input.entries.length : input.entries.length - added };
  }, ' On retry, reuse the same batch_id.'),
  ...itemTools(nutritionApiPath, 'meal', 'meal', meal, { canCreate: false }),
];
