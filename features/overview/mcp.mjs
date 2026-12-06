import { apiTool } from '../../platform/mcp/api-tool.mjs';
import { datedBatchSchema, daySchema, objectSchema } from '../../platform/mcp/schema.mjs';
import { mealToolEntries } from '../nutrition/mcp-schemas.mjs';
import { overviewApiPath, overviewBatchLimit, overviewSummaryPath } from './contract.mjs';

export const overviewTools = [
  apiTool(overviewSummaryPath, {
    name: 'list_overview_day',
    title: 'Show daily overview',
    description: 'Shows daily nutrition totals, workout status, and the next planned workout.',
    annotations: { readOnlyHint: true },
    inputSchema: objectSchema({ day: daySchema }),
  }, (request, { day }) => request('?' + new URLSearchParams({ day }))),
  apiTool(overviewApiPath, {
    name: 'add_overview_entries',
    title: 'Add meals',
    description: 'Adds meals in a single batch. Use the workout tools to plan or record a workout for a date. ' +
      'Label calorie estimates. On retry, reuse the same batch_id.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: datedBatchSchema({ oneOf: mealToolEntries }, overviewBatchLimit),
  }, async (request, input) => {
    const { day, added, replayed } = await request('/batch', 'POST', input);
    return { day, added: replayed ? 0 : added, already_saved: replayed ? input.entries.length : input.entries.length - added };
  }, ' On retry, reuse the same batch_id.'),
];
