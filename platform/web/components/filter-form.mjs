import { readFile } from 'node:fs/promises';
import { renderTemplate } from '../assets.mjs';

const template = await readFile(new URL('filter-form.html', import.meta.url), 'utf8');

export function renderFilterForm(options) {
  return renderTemplate(template, options);
}
