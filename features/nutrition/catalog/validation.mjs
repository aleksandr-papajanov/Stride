import { invalid, readName, requireId, requireRecord } from '../../../platform/input.mjs';
import { readGrams, readNutrients, round, scaledNutrients, sumNutrients } from '../nutrients.mjs';
import { readMeasure, readUnit, resolveMeasure } from '../units.mjs';
import { catalogNameLimit, productReferenceLimit, recipeIngredientsLimit, recipeInstructionsLimit } from './contract.mjs';

function text(value = '', max) {
  if (typeof value !== 'string' || value.length > max) throw invalid('Text must be no longer than ' + max + '.');
  return value.trim();
}

export function prepareProduct(input, _db, existing) {
  if (input?.verified !== undefined && typeof input.verified !== 'boolean') throw invalid('Provide a valid product verification status.');
  const unit = input?.unit === undefined ? existing?.unit : readUnit(input.unit);
  return {
    name: readName(input?.name, catalogNameLimit),
    per100: readNutrients(input?.per100, true),
    verified: input?.verified ?? false,
    reference: text(input?.reference, productReferenceLimit),
    ...(unit ? { unit } : {}),
  };
}

export async function prepareRecipe(input, { products }, existing) {
  const name = readName(input?.name, catalogNameLimit);
  const instructions = text(input?.instructions, recipeInstructionsLimit);
  if (!Array.isArray(input?.ingredients) || input.ingredients.length < 1 || input.ingredients.length > recipeIngredientsLimit) {
    throw invalid('Add 1 to ' + recipeIngredientsLimit + ' ingredients.');
  }
  const snapshots = new Map((existing?.ingredients ?? []).filter(({ product_id }) => product_id)
    .map((ingredient) => [ingredient.product_id, ingredient]));
  const ids = [...new Set(input.ingredients.map((ingredient) => ingredient?.product_id).filter(Boolean))];
  ids.forEach(requireId);
  const knownProducts = await products.index(ids);
  const ingredients = input.ingredients.map((ingredient) => {
    const productId = ingredient?.product_id;
    if (productId) {
      const saved = requireRecord(knownProducts.get(productId) ?? snapshots.get(productId));
      readMeasure(ingredient);
      const previous = ingredient.units === undefined ? undefined : existing?.ingredients.find((item) =>
        item.product_id === productId && item.units === ingredient.units && item.unit);
      const measure = previous
        ? { grams: previous.grams, units: previous.units, unit: previous.unit }
        : resolveMeasure(ingredient, saved.unit);
      return { product_id: productId, name: saved.name, ...measure, per100: saved.per100 };
    }
    if (ingredient?.units !== undefined) throw invalid('Choose a catalog product to enter a unit count.');
    return { name: readName(ingredient?.name, catalogNameLimit), grams: readGrams(ingredient?.grams), per100: readNutrients(ingredient?.per100, true) };
  });
  const yieldGrams = readGrams(input.yield_grams ?? round(ingredients.reduce((sum, { grams }) => sum + grams, 0)));
  const nutrition = sumNutrients(ingredients.map(({ grams, per100 }) => scaledNutrients(per100, grams / 100)));
  const count = input.yield_units === undefined ? existing?.yield_units : input.yield_units;
  const label = input.unit_label === undefined ? existing?.unit?.label : input.unit_label;
  if (count != null && (!Number.isFinite(count) || count <= 0)) throw invalid('Enter a positive recipe yield in units.');
  const unitGrams = yieldGrams / count;
  const unit = count == null ? null : { ...readUnit({ label, grams: unitGrams }), grams: unitGrams };
  return { name, instructions, ingredients, yield_grams: yieldGrams, nutrition, ...(unit ? { yield_units: count, unit } : {}) };
}
