import { nutrientKeys } from '../nutrients.mjs';

const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
export const nutrientDisplay = [
  { key: 'calories', label: 'Calories', unit: 'kcal', portionUnit: 'kcal', mark: '⚡︎' },
  { key: 'protein_g', label: 'Protein', unit: 'g', portionUnit: 'g protein', mark: 'P' },
  { key: 'fat_g', label: 'Fat', unit: 'g', portionUnit: 'g fat', mark: 'F' },
  { key: 'carbs_g', label: 'Carbs', unit: 'g', portionUnit: 'g carbs', mark: 'C' },
];

export function blankNutrients() {
  return Object.fromEntries(nutrientKeys.map((key) => [key, '']));
}

export function numeric(value) {
  return value === '' || value === null || value === undefined ? NaN : Number(value);
}

export function valuesOf(input) {
  const values = Object.fromEntries(nutrientKeys.map((key) => [key, numeric(input[key])]));
  if (Object.values(values).some((value) => !Number.isFinite(value) || value < 0)) {
    throw new Error('Enter calories, protein, fat, and carbs.');
  }
  return values;
}

export function nutrientsLabel(values) {
  return nutrientLabels(values).map(({ label }) => label).join(' · ');
}

export function nutrientLabels(values) {
  return nutrientDisplay.map(({ key, unit, portionUnit, mark }) => {
    const amount = number.format(values[key]);
    return {
      key, mark, label: amount + ' ' + portionUnit,
      compactValue: unit === 'kcal' ? amount : amount + ' ' + unit,
    };
  });
}
export function formatNumber(value) {
  return number.format(value);
}

export function portionWeightLabel({ grams, units, unit }) {
  const weight = formatNumber(grams) + ' g';
  return unit && units !== undefined ? formatNumber(units) + ' ' + unit.label + ' (' + weight + ')' : weight;
}
