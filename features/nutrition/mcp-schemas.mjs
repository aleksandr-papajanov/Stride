import { uuidPattern } from '../../platform/input.mjs';
import { objectSchema } from '../../platform/mcp/schema.mjs';
import { gramsLimit, mealKind, mealNameLimit, portionLimits } from './contract.mjs';
import { unitLabelLimit } from './units.mjs';

export const idSchema = { type: 'string', pattern: uuidPattern };
export const gramsSchema = { type: 'number', exclusiveMinimum: 0, maximum: gramsLimit };
export const unitsSchema = { type: 'number', exclusiveMinimum: 0, description: 'Count in the catalog item’s configured unit.' };
export const unitLabelSchema = { type: 'string', minLength: 1, maxLength: unitLabelLimit };

export function nutrientsSchema({ calories, macros }) {
  const metric = (maximum) => ({ type: 'number', minimum: 0, maximum });
  return objectSchema({
    calories: metric(calories), protein_g: metric(macros), fat_g: metric(macros), carbs_g: metric(macros),
  });
}

export function requiredFields(properties, required) {
  return { ...objectSchema(properties), required };
}

export function mealOptions(kind) {
  const type = (...values) => ({ type: 'string', enum: values });
  const marker = kind ? { kind: type(kind) } : {};
  return [
    requiredFields({
      ...marker,
      name: { type: 'string', minLength: 1, maxLength: mealNameLimit },
      grams: gramsSchema,
      nutrition: nutrientsSchema(portionLimits),
      source: objectSchema({ type: type('manual') }),
    }, [...Object.keys(marker), 'name', 'grams', 'nutrition']),
    objectSchema({
      ...marker, grams: gramsSchema, source: objectSchema({ type: type('product', 'recipe'), id: idSchema }),
    }),
    objectSchema({
      ...marker, units: unitsSchema, source: objectSchema({ type: type('product', 'recipe'), id: idSchema }),
    }),
  ];
}

export const mealToolEntries = mealOptions(mealKind);
