import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { modules } from './modules/index.mjs';
import { brand } from './shared/brand.mjs';

const root = new URL('./', import.meta.url);
const read = (file) => readFile(new URL(file, root), 'utf8');
const [template, script, style] = await Promise.all(['index.html', 'app.js', 'style.css'].map((file) => read('public/' + file)));
const sections = await Promise.all(modules.map(async (module) => {
  const folder = 'modules/' + module.slug + '/frontend/';
  const [entries, stats] = await Promise.all([read(folder + 'entry.html'), read(folder + 'stats.html')]);
  return { ...module, entries, stats };
}));
const pages = [
  { slug: '', title: 'Сводка', heading: 'Твой день', api: { path: '/api/entries' }, sections },
  ...sections.map((section) => ({ ...section, heading: section.title, sections: [section] })),
];

const assets = {
  '/app.js': { type: 'text/javascript; charset=utf-8', body: script },
  '/style.css': { type: 'text/css; charset=utf-8', body: style },
};
for (const page of pages) {
  const navigation = pages.map(({ slug, title }) =>
    `<a href="/${slug}"${page.slug === slug ? ' aria-current="page"' : ''}>${title}</a>`
  ).join('');
  const values = {
    brand,
    title: page.title,
    heading: page.heading,
    page: page.slug,
    api: page.api.path,
    navigation,
    stats: page.sections.map((section) => section.stats).join('\n'),
    entries: page.sections.map((section) => section.entries).join('\n'),
  };
  const body = template.replace(/{{(\w+)}}/g, (_, key) => values[key]);
  const asset = { type: 'text/html; charset=utf-8', body };
  assets['/' + page.slug] = asset;
  if (page.slug) assets['/' + page.slug + '/'] = asset;
}

await build({
  entryPoints: [fileURLToPath(new URL('worker.mjs', root))],
  outfile: fileURLToPath(new URL('dist/server/index.js', root)),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  define: { __SITE_ASSETS__: JSON.stringify(assets) },
});
