import { invalid, readName, requireDay, requireId, requireRecord } from '../../platform/input.mjs';
import { mealKind, mealNameLimit } from './contract.mjs';
import { readGrams, readNutrients, scaledNutrients, sumNutrients } from './nutrients.mjs';
import { readMeasure, resolveMeasure } from './units.mjs';

export function prepareMeal(input) {
  const { kind = mealKind, day, name, grams, units, nutrition, source } = input ?? {};
  requireDay(day);
  if (kind !== mealKind) throw invalid('Nutrition entries must be food.');

  const type = source?.type ?? 'manual';
  if (type === 'manual') {
    if (units !== undefined) throw invalid('Choose a catalog item to enter a unit count.');
    return { kind, day, name: readName(name, mealNameLimit), grams: readGrams(grams), nutrition: readNutrients(nutrition), source: { type } };
  }
  if (type !== 'product' && type !== 'recipe') throw invalid('Choose a product, recipe, or manual entry.');
  requireId(source.id);
  return { kind, day, ...readMeasure({ grams, units }), source: { type, id: source.id } };
}

export async function resolveMeal(entry, { products, recipes }) {
  if (entry.kind !== mealKind) return entry;
  const { id, kind, day, source } = entry;
  let measure = entry.measureSnapshot ?? { grams: entry.grams };
  let { name, nutrition } = entry;
  if (source.type === 'product') {
    const row = requireRecord(await products.get(source.id));
    name = row.name;
    measure = resolveMeasure(entry, row.unit);
    nutrition = scaledNutrients(row.per100, measure.grams / 100);
  } else if (source.type === 'recipe') {
    const row = requireRecord(await recipes.get(source.id));
    name = row.name;
    measure = resolveMeasure(entry, row.unit);
    nutrition = scaledNutrients(row.nutrition, measure.grams / row.yield_grams);
  }
  return {
    ...(id === undefined ? {} : { id }),
    kind, day, name, amount: Math.round(nutrition.calories),
    details: { ...measure, nutrition: readNutrients(nutrition), source },
  };
}

export function preserveMealDetails(entry, previous) {
  if (entry.source?.type === 'manual' && previous.details?.unit && entry.grams === previous.details.grams) {
    const { grams, units, unit } = previous.details;
    return { ...entry, measureSnapshot: { grams, units, unit } };
  }
  return entry;
}

export function addNutritionTotals(summary) {
  const groups = new Map();
  for (const entry of summary.entries) {
    if (entry.kind !== mealKind) continue;
    if (!groups.has(entry.day)) groups.set(entry.day, []);
    groups.get(entry.day).push(entry);
  }

  for (const [day, entries] of groups) {
    summary.totals[day][mealKind].nutrition = sumNutrients(entries.map(({ details }) => details.nutrition));
  }
  return summary;
}
