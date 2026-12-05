import { brand } from '../../platform/brand.mjs';
import { toolFailure, toolResult } from '../../platform/mcp/result.mjs';
import { batchSchema, daySchema, objectSchema } from './contract.mjs';
import { JournalApiError, journalClient } from './client.mjs';

function apiFailure(error, retryHint = '') {
  if (!(error instanceof JournalApiError)) throw error;
  return toolFailure(error.message + (error.status === 503 ? retryHint : ''));
}

export function diaryTools({ path, items, listName, listTitle, addName, addTitle, subject }) {
  return [
    {
      name: listName, title: listTitle,
      description: 'Показывает ' + subject + ' за указанную дату из личного дневника «' + brand + '».',
      annotations: { readOnlyHint: true },
      inputSchema: objectSchema({ day: daySchema }),
      async call(send, { day = '' } = {}) {
        try {
          const rows = await journalClient({ path, send }).listDay(day);
          return toolResult({ day, entries: rows.map(({ kind, name, amount }) => ({ kind, name, amount })) });
        } catch (error) {
          return apiFailure(error);
        }
      },
    },
    {
      name: addName, title: addTitle,
      description: 'Добавляет ' + subject + ' в личный дневник «' + brand +
        '». Покажи дату, позиции, порции, калории и длительность там, где это применимо. ' +
        'Помечай оценочные калории и уточняй существенные пропуски. Вызывай после подтверждения пользователем. ' +
        'Для повтора используй тот же batch_id.',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: batchSchema(items),
      async call(send, input) {
        try {
          const result = await journalClient({ path, send }).createEntries(input);
          const added = result.replayed ? 0 : result.added;
          return toolResult({ day: result.day, added, already_saved: result.entries.length - added });
        } catch (error) {
          return apiFailure(error, ' При повторе используй тот же batch_id.');
        }
      },
    },
  ];
}
