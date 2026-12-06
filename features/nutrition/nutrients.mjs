import { invalid } from '../../platform/input.mjs';
import { gramsLimit, per100Limits, portionLimits } from './contract.mjs';

export const nutrientKeys = ['calories', 'protein_g', 'fat_g', 'carbs_g'];

export function round(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function readGrams(value) {
  if (!Number.isFinite(value) || value <= 0 || value > gramsLimit || round(value) === 0) {
    throw invalid('Enter a weight greater than 0 and no more than 100,000 g.');
  }
  return round(value);
}

export function readNutrients(input, per100 = false) {
  const limits = per100 ? per100Limits : portionLimits;
  const values = {};
  for (const key of nutrientKeys) {
    const value = input?.[key];
    const max = key === 'calories' ? limits.calories : limits.macros;
    if (!Number.isFinite(value) || value < 0 || value > max) {
      throw invalid('Enter valid values for calories, protein, fat, and carbs.');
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
