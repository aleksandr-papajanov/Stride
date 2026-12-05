import { getOwner } from './auth.mjs';
import { brand } from './brand.mjs';
import { journalService } from './backend/journal-service.mjs';
import { ResourceError } from './backend/resource-error.mjs';

const daySchema = { type: 'string', description: 'Дата YYYY-MM-DD в часовом поясе пользователя.' };

function objectSchema(properties) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}

function toolResult(value, isError = false) {
  return { content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }], isError };
}

export function journalMcp({ kind, listName, listTitle, addName, addTitle, subject }) {
  const entryProperties = {
    name: { type: 'string', minLength: 1, maxLength: 120, description: 'Название продукта с порцией или вид тренировки.' },
    amount: {
      type: 'integer', minimum: kind === 'workout' ? 1 : 0, maximum: kind === 'workout' ? 1440 : 20000,
      description: 'Калории для всей порции еды или длительность тренировки в минутах.',
    },
  };
  if (!kind) entryProperties.kind = { type: 'string', enum: ['food', 'workout'] };
  const tools = [
    {
      name: listName, title: listTitle,
      description: `Показывает ${subject} за указанную дату из личного дневника «${brand}».`,
      annotations: { readOnlyHint: true },
      inputSchema: objectSchema({ day: daySchema }),
    },
    {
      name: addName, title: addTitle,
      description: `Добавляет ${subject} в личный дневник «${brand}». Покажи дату, позиции, порции, калории и длительность там, где это применимо. Помечай оценочные калории и уточняй существенные пропуски. Вызывай после подтверждения пользователем. Для повтора используй тот же batch_id.`,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: objectSchema({
        day: daySchema,
        batch_id: { type: 'string', description: 'Новый случайный UUID для каждой подтверждённой группы записей.' },
        entries: { type: 'array', minItems: 1, maxItems: 20, items: objectSchema(entryProperties) },
      }),
    },
  ];

  return {
    tools,
    async call(request, db, params) {
      try {
        const journal = journalService(db, getOwner(request), kind);
        const { day = '', batch_id: batchId, entries } = params.arguments ?? {};
        if (params.name === listName) {
          const rows = await journal.list(day);
          return toolResult({ day, entries: rows.map(({ kind, name, amount }) => ({ kind, name, amount })) });
        }
        return toolResult(await journal.createBatch(day, batchId, entries));
      } catch (error) {
        if (error instanceof ResourceError) return toolFailure(error.message);
        throw error;
      }
    },
  };
}

export function toolFailure(message) {
  return toolResult(message, true);
}
