import { invalid } from '../../platform/input.mjs';

export const nutrientKeys = ['calories', 'protein_g', 'fat_g', 'carbs_g'];

export function round(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function readGrams(value) {
  if (!Number.isFinite(value) || value <= 0 || value > 100000 || round(value) === 0) {
    throw invalid('Укажи вес больше 0 и не больше 100 000 г.');
  }
  return round(value);
}

export function readNutrients(input, per100 = false) {
  const values = {};
  for (const key of nutrientKeys) {
    const value = input?.[key];
    const max = per100 ? (key === 'calories' ? 1000 : 100) : (key === 'calories' ? 20000 : 100000);
    if (!Number.isFinite(value) || value < 0 || value > max) {
      throw invalid('Заполни все четыре значения КБЖУ допустимыми числами.');
    }
    values[key] = round(value);
  }
  return values;
}

export function scaledNutrients(nutrition, factor) {
  return Object.fromEntries(nutrientKeys.map((key) => [key, round(nutrition[key] * factor)]));
}

export function sumNutrients(parts) {
  return Object.fromEntries(nutrientKeys.map((key) => [key, round(parts.reduce((sum, part) => sum + part[key], 0))]));
}
