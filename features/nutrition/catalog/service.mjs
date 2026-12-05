import { invalid, readName, requireId, requireOwner, requireRecord } from '../../../platform/input.mjs';
import { readGrams, readNutrients, round, scaledNutrients, sumNutrients } from '../nutrients.mjs';
import { nutritionCatalog } from './repository.mjs';

function text(value = '', max) {
  if (typeof value !== 'string' || value.length > max) throw invalid('Текст превышает допустимую длину ' + max + '.');
  return value.trim();
}

function product(input) {
  if (input?.verified !== undefined && typeof input.verified !== 'boolean') throw invalid('Укажи статус проверки продукта.');
  return {
    name: readName(input?.name, 120),
    per100: readNutrients(input?.per100, true),
    verified: input?.verified ?? false,
    reference: text(input?.reference, 500),
  };
}

async function recipe(input, products, existing) {
  const name = readName(input?.name, 120);
  const instructions = text(input?.instructions, 12000);
  if (!Array.isArray(input?.ingredients) || input.ingredients.length < 1 || input.ingredients.length > 50) {
    throw invalid('Добавь от 1 до 50 ингредиентов.');
  }
  const snapshots = new Map((existing?.ingredients ?? []).filter(({ product_id }) => product_id)
    .map((ingredient) => [ingredient.product_id, ingredient]));
  const ids = [...new Set(input.ingredients.map((ingredient) => ingredient?.product_id).filter(Boolean))];
  ids.forEach(requireId);
  const knownProducts = await products.index(ids);
  const ingredients = input.ingredients.map((ingredient) => {
    const grams = readGrams(ingredient?.grams);
    const productId = ingredient?.product_id;
    if (productId) {
      const saved = requireRecord(knownProducts.get(productId) ?? snapshots.get(productId));
      return { product_id: productId, name: saved.name, grams, per100: saved.per100 };
    }
    return { name: readName(ingredient?.name, 120), grams, per100: readNutrients(ingredient?.per100, true) };
  });
  const yieldGrams = readGrams(input.yield_grams ?? round(ingredients.reduce((sum, { grams }) => sum + grams, 0)));
  const nutrition = sumNutrients(ingredients.map(({ grams, per100 }) => scaledNutrients(per100, grams / 100)));
  return { name, instructions, ingredients, yield_grams: yieldGrams, nutrition };
}

export function openCatalog(db, owner, type) {
  requireOwner(owner);
  const catalog = nutritionCatalog(db, owner);
  const rows = catalog[type];
  const prepare = type === 'products' ? product : (input, existing) => recipe(input, catalog.products, existing);
  return {
    list: rows.list,
    async get(id) {
      requireId(id);
      return requireRecord(await rows.get(id));
    },
    async create(input) {
      return rows.insert(await prepare(input));
    },
    async update(id, input) {
      requireId(id);
      const existing = requireRecord(await rows.get(id));
      return requireRecord(await rows.update(id, await prepare(input, existing)));
    },
    async remove(id) {
      requireId(id);
      await rows.remove(id);
      return { id };
    },
  };
}
