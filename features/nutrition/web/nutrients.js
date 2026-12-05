import { nutrientKeys } from '../nutrients.mjs';

const number = new Intl.NumberFormat('ru', { maximumFractionDigits: 2 });
const units = ['ккал', 'г белка', 'г жира', 'г углеводов'];

export function blankNutrients() {
  return Object.fromEntries(nutrientKeys.map((key) => [key, '']));
}

export function numeric(value) {
  return value === '' || value === null || value === undefined ? NaN : Number(value);
}

export function valuesOf(input) {
  const values = Object.fromEntries(nutrientKeys.map((key) => [key, numeric(input[key])]));
  if (Object.values(values).some((value) => !Number.isFinite(value) || value < 0)) {
    throw new Error('Заполни все четыре значения КБЖУ.');
  }
  return values;
}

export function nutrientsLabel(values) {
  return nutrientKeys.map((key, index) => number.format(values[key]) + ' ' + units[index]).join(' · ');
}

export function formatNumber(value) {
  return number.format(value);
}
