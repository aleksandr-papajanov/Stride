import { readFile } from 'node:fs/promises';

export const nutritionCatalogPage = {
  path: '/nutrition/catalog',
  title: 'Каталоги',
  async renderPage({ navigation }) {
    const html = await readFile(new URL('catalog.html', import.meta.url), 'utf8');
    return html.replace('{{navigation}}', () => navigation);
  },
};
