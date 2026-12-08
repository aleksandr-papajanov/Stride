import { readFile } from 'node:fs/promises';
import { renderTemplate } from '../assets.mjs';
import { renderEditorRows } from './editor-list.mjs';

const template = await readFile(new URL('catalog-picker.html', import.meta.url), 'utf8');

export function renderCatalogPicker(queryLimit) {
  return renderTemplate(template, {
    queryLimit,
    results: renderEditorRows({
      each: 'item in results', key: 'item.id', label: 'item.name', select: 'choose(item)', disabled: 'pickerDisabled',
      nutrients: false, details: "item.verified ? 'Nutrition verified' : ''",
      ref: 'results', busy: 'searching', show: 'results.length',
    }),
  });
}
