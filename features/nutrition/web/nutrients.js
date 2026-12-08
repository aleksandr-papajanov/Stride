import { nutrientKeys } from '../nutrients.mjs';

const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const wholeNumber = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
export const nutrientDisplay = [
  { key: 'calories', label: 'Calories', icon: 'bolt', unit: 'kcal', portionUnit: 'kcal' },
  { key: 'protein_g', label: 'Protein', icon: 'fitness_center', unit: 'g', portionUnit: 'g protein' },
  { key: 'fat_g', label: 'Fat', icon: 'water_drop', unit: 'g', portionUnit: 'g fat' },
  { key: 'carbs_g', label: 'Carbs', icon: 'grain', unit: 'g', portionUnit: 'g carbs' },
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
  return nutrientDisplay.map(({ key, icon, portionUnit }) => ({
    key, icon,
    label: number.format(values[key]) + ' ' + portionUnit,
    compactValue: formatWholeNumber(values[key]),
  }));
}
export function formatNumber(value) {
  return number.format(value);
}

export function formatWholeNumber(value) {
  return wholeNumber.format(value);
}

export function portionWeightLabel({ grams, units, unit }) {
  const weight = formatNumber(grams) + ' g';
  return unit && units !== undefined ? formatNumber(units) + ' ' + unit.label + ' (' + weight + ')' : weight;
}
