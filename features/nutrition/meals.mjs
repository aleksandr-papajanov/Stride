import { invalid, readName, requireDay, requireId, requireRecord } from '../../platform/input.mjs';
import { calorieLimits, mealKind, mealNameLimit } from './contract.mjs';
import { readGrams, readNutrients, round, scaledNutrients, sumNutrients } from './nutrients.mjs';
import { nutritionCatalog } from './catalog/repository.mjs';

export function prepareMeal(input) {
  const { kind = mealKind, day, name, amount, grams, nutrition, source } = input ?? {};
  requireDay(day);
  if (kind !== mealKind) throw invalid('В разделе питания можно сохранять только еду.');

  if (source !== undefined || nutrition !== undefined || grams !== undefined) {
    const weight = readGrams(grams);
    const type = source?.type ?? 'manual';
    if (type === 'manual') {
      return { kind, day, name: readName(name, mealNameLimit), grams: weight, nutrition: readNutrients(nutrition), source: { type } };
    }
    if (type !== 'product' && type !== 'recipe') throw invalid('Выбери продукт, рецепт или ручной ввод.');
    requireId(source.id);
    return { kind, day, grams: weight, source: { type, id: source.id } };
  }

  if (!Number.isInteger(amount) || amount < calorieLimits.min || amount > calorieLimits.max) {
    throw invalid('Укажи калории целым числом от ' + calorieLimits.min + ' до ' + calorieLimits.max + '.');
  }
  return { kind, day, name: readName(name, mealNameLimit), amount };
}

export function mealResolver(db, owner) {
  const { products, recipes } = nutritionCatalog(db, owner);
  return async (entry) => {
    if (!entry.source) return entry;
    const { id, kind, day, grams, source } = entry;
    let { name, nutrition } = entry;
    if (source.type === 'product') {
      const row = requireRecord(await products.get(source.id));
      name = row.name;
      nutrition = scaledNutrients(row.per100, grams / 100);
    } else if (source.type === 'recipe') {
      const row = requireRecord(await recipes.get(source.id));
      name = row.name;
      nutrition = scaledNutrients(row.nutrition, grams / row.yield_grams);
    }
    return {
      ...(id === undefined ? {} : { id }),
      kind, day, name, amount: Math.round(nutrition.calories),
      details: { grams, nutrition: readNutrients(nutrition), source },
    };
  };
}

export function addNutritionTotals(summary) {
  const groups = new Map();
  for (const entry of summary.entries) {
    if (entry.kind !== mealKind) continue;
    if (!groups.has(entry.day)) groups.set(entry.day, []);
    groups.get(entry.day).push(entry);
  }

  for (const [day, entries] of groups) {
    const known = entries.filter(({ details }) => details);
    if (!known.length) continue;
    const nutrition = sumNutrients(known.map(({ details }) => details.nutrition));
    nutrition.calories = round(nutrition.calories + entries.filter(({ details }) => !details).reduce((sum, { amount }) => sum + amount, 0));
    summary.totals[day][mealKind].nutrition = { ...nutrition, missing_macros: entries.length - known.length };
  }
  return summary;
}
