import { readFile } from 'node:fs/promises';

export const overviewPage = {
  path: '/',
  title: 'Overview',
  renderPage: () => readFile(new URL('overview.html', import.meta.url), 'utf8'),
};
