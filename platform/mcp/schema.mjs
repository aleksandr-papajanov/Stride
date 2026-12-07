import { dayPattern } from '../calendar.mjs';
import { uuidPattern } from '../input.mjs';
import { listPageLimit, listQueryLimit } from '../list-query.mjs';

export function objectSchema(properties) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}

export const daySchema = { type: 'string', pattern: dayPattern, description: 'Calendar date YYYY-MM-DD.' };

export function listSchema(filters) {
  return { ...objectSchema({
    q: { type: 'string', maxLength: listQueryLimit },
    page: { type: 'integer', minimum: 1, maximum: listPageLimit },
    ...filters,
  }), required: [] };
}

export function datedBatchSchema(items, limit) {
  return objectSchema({
    day: daySchema,
    batch_id: { type: 'string', pattern: uuidPattern, description: 'One UUID per operation.' },
    entries: { type: 'array', minItems: 1, maxItems: limit, items },
  });
}
