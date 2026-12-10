import { readFile } from 'node:fs/promises';
import { renderTemplate } from '../../../platform/web/assets.mjs';
import { renderFilterForm } from '../../../platform/web/components/filter-form.mjs';
import { journalQueryLimit, journalSorts, journalStatuses } from '../../journal/contract.mjs';

function options(labels) {
  return Object.entries(labels).map(([key, label]) => '<option value="' + key + '">' + label + '</option>').join('');
}

export const overviewPage = {
  path: '/',
  title: 'Overview',
  icon: 'dashboard',
  async renderPage() {
    const [page, journal, fields] = await Promise.all(['overview.html', '../../journal/web/journal.html', '../../journal/web/filters.html']
      .map((file) => readFile(new URL(file, import.meta.url), 'utf8')));
    return renderTemplate(page, {
      journal: renderTemplate(journal, {
        filters: renderFilterForm({
          label: 'Filter agent journal', searchLabel: 'Search journal', query: 'filters',
          queryLimit: journalQueryLimit, placeholder: 'Title or summary',
          fields: renderTemplate(fields, { statusOptions: options(journalStatuses), sortOptions: options(journalSorts) }),
        }),
      }),
    });
  },
};
