import { apiTool } from '../../platform/mcp/api-tool.mjs';
import { datedBatchSchema, daySchema, objectSchema } from '../../platform/mcp/schema.mjs';
import { mealToolEntries } from '../nutrition/mcp.mjs';
import { workoutToolEntry } from '../workouts/mcp.mjs';
import { overviewApi, overviewBatchLimit } from './contract.mjs';

export const overviewTools = [
  apiTool(overviewApi, {
    name: 'list_overview_day',
    title: 'Показать сводку за день',
    description: 'Показывает питание и тренировки за указанную дату.',
    annotations: { readOnlyHint: true },
    inputSchema: objectSchema({ day: daySchema }),
  }, async (request, { day = '' } = {}) => {
    const rows = await request('?' + new URLSearchParams({ day }));
    return { day, entries: rows };
  }),
  apiTool(overviewApi, {
    name: 'add_overview_entries',
    title: 'Добавить питание и тренировки',
    description: 'Сохраняет питание и тренировки одним пакетом. Покажи пользователю дату, порции, калории и длительность. ' +
      'Отмечай оценочную калорийность. Выполняй после подтверждения. При повторе используй прежний batch_id.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: datedBatchSchema({ oneOf: [...mealToolEntries, workoutToolEntry] }, overviewBatchLimit),
  }, async (request, input) => {
    const { day, added, replayed } = await request('/batch', 'POST', input);
    return { day, added: replayed ? 0 : added, already_saved: replayed ? input.entries.length : input.entries.length - added };
  }, ' При повторе используй тот же batch_id.'),
];
