import { getOwner } from './auth.mjs';
import { openJournal, uuid, validDay, validEntry } from './db.mjs';

const daySchema = { type: 'string', description: 'Дата YYYY-MM-DD в часовом поясе пользователя.' };

function objectSchema(properties) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}

function toolResult(value, isError = false) {
  return { content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }], isError };
}

async function batchEntryId(batchId, index) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(batchId.toLowerCase() + ':' + index));
  const hex = Array.from(new Uint8Array(hash).slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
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
      description: 'Показывает ' + subject + ' за указанную дату из личного дневника «Форма».',
      annotations: { readOnlyHint: true },
      inputSchema: objectSchema({ day: daySchema }),
    },
    {
      name: addName, title: addTitle,
      description: 'Добавляет ' + subject + ' в личный дневник «Форма». Покажи дату, позиции, порции, калории и длительность там, где это применимо. Помечай оценочные калории и уточняй существенные пропуски. Вызывай после подтверждения пользователем. Для повтора используй тот же batch_id.',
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
      const owner = getOwner(request);
      if (!owner) return toolResult('Войди через ChatGPT, чтобы открыть личный дневник.', true);
      const args = params.arguments;
      if (!validDay(args?.day)) return toolResult('Укажи дату в формате YYYY-MM-DD.', true);
      const journal = openJournal(db, owner, kind);
      if (params.name === listName) {
        const rows = await journal.list(args.day);
        const entries = rows.map(({ kind, name, amount }) => ({ kind, name, amount }));
        return toolResult({ day: args.day, entries });
      }
      if (typeof args.batch_id !== 'string' || !uuid.test(args.batch_id)
          || !Array.isArray(args.entries) || args.entries.length < 1 || args.entries.length > 20) {
        return toolResult('Укажи UUID группы и от 1 до 20 записей.', true);
      }
      const entries = args.entries.map((entry) => ({
        kind: kind ?? entry?.kind, day: args.day, name: entry?.name, amount: entry?.amount,
      }));
      if (!entries.every(validEntry)) return toolResult('Проверь названия, калории и длительность. Записи не добавлены.', true);
      const batchId = kind ? kind + ':' + args.batch_id : args.batch_id;
      const ids = await Promise.all(entries.map((_, index) => batchEntryId(batchId, index)));
      const added = await journal.insertBatch(ids, entries);
      return toolResult({ day: args.day, added, already_saved: entries.length - added });
    },
  };
}

export function toolFailure(message) {
  return toolResult(message, true);
}
