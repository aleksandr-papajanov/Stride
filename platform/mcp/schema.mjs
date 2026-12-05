import { dayPattern } from '../calendar.mjs';
import { uuidPattern } from '../input.mjs';

export function objectSchema(properties) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}

export const daySchema = { type: 'string', pattern: dayPattern, description: 'Календарная дата YYYY-MM-DD.' };

export function datedEntrySchema(amount, maxNameLength, kind) {
  return objectSchema({
    ...(kind ? { kind: { type: 'string', enum: [kind] } } : {}),
    name: { type: 'string', minLength: 1, maxLength: maxNameLength, description: 'Название записи.' },
    amount,
  });
}

export function datedBatchSchema(items, limit) {
  return objectSchema({
    day: daySchema,
    batch_id: { type: 'string', pattern: uuidPattern, description: 'Один UUID на подтверждённую операцию.' },
    entries: { type: 'array', minItems: 1, maxItems: limit, items },
  });
}
