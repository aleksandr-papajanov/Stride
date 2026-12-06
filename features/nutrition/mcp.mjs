import { apiTool } from '../../platform/mcp/api-tool.mjs';
import { datedBatchSchema, daySchema, objectSchema } from '../../platform/mcp/schema.mjs';
import { mealBatchLimit, nutritionApiPath } from './contract.mjs';
import { itemTools, readOnly, writes } from './mcp-item-tools.mjs';
import { mealOptions, requiredFields } from './mcp-schemas.mjs';

const meal = { oneOf: mealOptions().map(({ properties, required }) =>
  requiredFields({ ...properties, day: daySchema }, [...required, 'day'])) };

export const mealTools = [
  apiTool(nutritionApiPath, {
    name: 'nutrition_list_meals',
    title: 'List meals for a day',
    description: 'Shows portion weight, nutrition, and source.',
    annotations: readOnly, inputSchema: objectSchema({ day: daySchema }),
  }, async (request, { day = '' } = {}) => ({ day, entries: await request('?' + new URLSearchParams({ day })) })),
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
