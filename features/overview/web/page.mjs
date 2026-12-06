import { readFile } from 'node:fs/promises';
import { renderTemplate } from '../../../platform/web/assets.mjs';
import { journalQueryLimit, journalSorts, journalStatuses } from '../../journal/contract.mjs';

function options(labels) {
  return Object.entries(labels).map(([key, label]) => '<option value="' + key + '">' + label + '</option>').join('');
}

export const overviewPage = {
  path: '/',
  title: 'Overview',
  async renderPage() {
    const [page, journal] = await Promise.all(['overview.html', '../../journal/web/journal.html']
      .map((file) => readFile(new URL(file, import.meta.url), 'utf8')));
    return renderTemplate(page, {
      journal: renderTemplate(journal, {
        queryLimit: journalQueryLimit, statusOptions: options(journalStatuses), sortOptions: options(journalSorts),
      }),
    });
  },
};
