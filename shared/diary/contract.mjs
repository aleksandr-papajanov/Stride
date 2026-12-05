export const nameMaxLength = 120;
export const batchLimit = 20;
export const rangeLimit = 31;
export const dayPattern = '^[0-9]{4}-[0-9]{2}-[0-9]{2}$';
export const uuidPattern = '^[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$';

export function objectSchema(properties) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}

export const daySchema = { type: 'string', pattern: dayPattern, description: 'Календарная дата YYYY-MM-DD.' };

export function entrySchema(amount, kind) {
  return objectSchema({
    ...(kind ? { kind: { type: 'string', enum: [kind] } } : {}),
    name: { type: 'string', minLength: 1, maxLength: nameMaxLength, description: 'Название записи.' },
    amount,
  });
}

export function batchSchema(items) {
  return objectSchema({
    day: daySchema,
    batch_id: { type: 'string', pattern: uuidPattern, description: 'Один UUID на подтверждённую операцию.' },
    entries: {
      type: 'array',
      minItems: 1,
      maxItems: batchLimit,
      items,
    },
  });
}
