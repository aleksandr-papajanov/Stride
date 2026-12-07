import { readFile } from 'node:fs/promises';
import { renderTemplate } from '../assets.mjs';

const template = await readFile(new URL('nutrient-summary.html', import.meta.url), 'utf8');

export function renderNutrientSummary({ context, values, verified }) {
  return renderTemplate(template, {
    context, values,
    verified: verified ? '<span x-show="' + verified + '">Nutrition verified</span>' : '',
  });
}
