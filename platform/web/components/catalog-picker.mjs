import { readFile } from 'node:fs/promises';
import { renderTemplate } from '../assets.mjs';

const template = await readFile(new URL('catalog-picker.html', import.meta.url), 'utf8');

export function renderCatalogPicker(queryLimit) {
  return renderTemplate(template, { queryLimit });
}
