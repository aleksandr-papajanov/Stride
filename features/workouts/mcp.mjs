import { apiTool } from '../../platform/mcp/api-tool.mjs';
import { datedBatchSchema, datedEntrySchema, daySchema, objectSchema } from '../../platform/mcp/schema.mjs';
import { durationLimits, workoutBatchLimit, workoutKind, workoutNameLimit, workoutsApiPath } from './contract.mjs';

const amountSchema = {
  type: 'integer',
  minimum: durationLimits.min,
  maximum: durationLimits.max,
  description: 'Количество в мин.',
};
export const workoutToolEntry = datedEntrySchema(amountSchema, workoutNameLimit, workoutKind);

export const workoutsTools = [
  apiTool(workoutsApiPath, {
    name: 'workouts_list_sessions',
    title: 'Показать тренировки за день',
    description: 'Показывает тренировки за указанную дату.',
    annotations: { readOnlyHint: true },
    inputSchema: objectSchema({ day: daySchema }),
  }, async (request, { day = '' } = {}) => {
    const rows = await request('?' + new URLSearchParams({ day }));
    return { day, entries: rows.map(({ kind, name, amount }) => ({ kind, name, amount })) };
  }),
  apiTool(workoutsApiPath, {
    name: 'workouts_add_sessions',
    title: 'Добавить тренировки',
    description: 'Покажи пользователю дату, тренировки и их длительность. Сохраняй только после подтверждения. При повторе используй прежний batch_id.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: datedBatchSchema(datedEntrySchema(amountSchema, workoutNameLimit), workoutBatchLimit),
  }, async (request, input) => {
    const { day, entries, added, replayed } = await request('/batch', 'POST', input);
    return { day, added: replayed ? 0 : added, already_saved: replayed ? entries.length : entries.length - added };
  }, ' При повторе используй тот же batch_id.'),
];
