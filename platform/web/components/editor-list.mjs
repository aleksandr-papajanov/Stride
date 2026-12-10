import { readFile } from 'node:fs/promises';
import { renderTemplate } from '../assets.mjs';
import { renderNutrientSummary } from './nutrient-summary.mjs';

const [panelTemplate, rowsTemplate] = await Promise.all(['editor-list.html', 'editor-rows.html']
  .map((file) => readFile(new URL(file, import.meta.url), 'utf8')));

// These options are build-time labels and Alpine expressions defined in feature source.
export function renderEditorRows({
  each, key, selected, disabled = 'false', select, label, details, nutrients = false, remove,
  rowMetadata, className = '', scroll = Boolean(select), show, busy, ref, sortKey, handle = '',
}) {
  return renderTemplate(rowsTemplate, {
    each, key, label, handle,
    itemAttributes: sortKey ? ':data-sort-key="' + sortKey + '"' : '',
    classes: (scroll ? '' : ' editor-rows-unbounded') + (className ? ' ' + className : ''),
    listAttributes: [
      show && 'x-show="' + show + '"',
      busy && ':aria-busy="' + busy + '"',
      ref && 'x-ref="' + ref + '"',
    ].filter(Boolean).join(' '),
    rowTag: select ? 'button' : 'div',
    rowClass: select ? 'row-select' : 'row-content',
    rowAttributes: select ? renderTemplate(
      'type="button" :disabled="{{disabled}}" @click="{{select}}" {{pressed}}',
      { disabled, select, pressed: selected ? ':aria-pressed="' + selected + '"' : '' },
    ) : '',
    metadata: rowMetadata ?? (nutrients ? renderNutrientSummary(nutrients)
      : (details ? '<small x-text="' + details + '" x-show="' + details + '"></small>' : '')),
    removeButton: remove ? renderTemplate(
      '<button class="icon-action" type="button" :aria-label="{{label}}" :disabled="{{disabled}}" x-show="{{show}}" @click="{{action}}">×</button>',
      { disabled, show: 'true', ...remove },
    ) : '',
  });
}

export function renderEditorList({ id, title, create, rows, empty, loading, beforeRows = '', show }) {
  const emptyState = empty ? renderTemplate(
    '<p class="empty" x-cloak x-show="{{show}}" {{binding}}>{{text}}</p>',
    { show: empty.show, binding: empty.binding ? 'x-text="' + empty.binding + '"' : '', text: empty.text ?? '' },
  ) : '';
  const content = emptyState + renderEditorRows(rows);
  return renderTemplate(panelTemplate, {
    id, title, beforeRows,
    visibility: show ? 'x-show="' + show + '"' : '',
    createButton: create ? renderTemplate(
      '<button class="button" type="button" :disabled="{{disabled}}" @click="{{action}}">{{label}}</button>',
      { disabled: 'false', ...create },
    ) : '',
    content: loading ? renderTemplate(
      '<div class="load-slot" data-loading="true" :data-loading="{{loading}}" :aria-busy="busy">{{content}}</div>',
      { loading, content },
    ) : content,
  });
}
