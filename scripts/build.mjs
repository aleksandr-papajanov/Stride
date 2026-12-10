import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { jobProfilesPage, jobsPage, jobVacancyPage } from '../features/jobs/web/page.mjs';
import { productsPage, recipesPage } from '../features/nutrition/catalog/web/page.mjs';
import { nutritionEditPage, nutritionPage, nutritionSettingsPage } from '../features/nutrition/web/page.mjs';
import { overviewPage } from '../features/overview/web/page.mjs';
import { vocabularyDecksPage, vocabularyPage, vocabularyWordsPage } from '../features/vocabulary/web/page.mjs';
import { exercisesPage, workoutEditPage, workoutsPage } from '../features/workouts/web/page.mjs';
import { brand } from '../platform/brand.mjs';
import { buildPageAssets } from '../platform/web/assets.mjs';

const root = new URL('../', import.meta.url);
const file = (path) => fileURLToPath(new URL(path, root));
const fonts = ['manrope-latin', 'manrope-cyrillic', 'instrument-serif-latin', 'material-symbols-rounded'];
const [pages, tokens, style, componentStyle, overviewStyle, nutritionStyle, workoutStyle, jobStyle, vocabularyStyle, theme, fontAssets, iconAssets, browserBuild] = await Promise.all([
  buildPageAssets([overviewPage, nutritionPage, workoutsPage, jobsPage, vocabularyPage, vocabularyWordsPage, vocabularyDecksPage, jobProfilesPage, jobVacancyPage, nutritionEditPage, productsPage, recipesPage, nutritionSettingsPage, workoutEditPage, exercisesPage]),
  readFile(file('platform/web/tokens.css'), 'utf8'),
  readFile(file('platform/web/style.css'), 'utf8'),
  readFile(file('platform/web/components/style.css'), 'utf8'),
  readFile(file('features/overview/web/style.css'), 'utf8'),
  readFile(file('features/nutrition/web/style.css'), 'utf8'),
  readFile(file('features/workouts/web/style.css'), 'utf8'),
  readFile(file('features/jobs/web/style.css'), 'utf8'),
  readFile(file('features/vocabulary/web/style.css'), 'utf8'),
  readFile(file('platform/web/theme.js'), 'utf8'),
  Promise.all(fonts.map(async (name) => {
    const body = await readFile(file('platform/web/fonts/' + name + '.woff2'), 'base64');
    return ['/fonts/' + name + '.woff2', { type: 'font/woff2', base64: body }];
  })),
  Promise.all([180, 192, 512].map(async (size) => {
    const path = '/icons/stride-' + size + '.png';
    const base64 = await readFile(file('platform/web' + path), 'base64');
    return [path, { type: 'image/png', base64 }];
  })),
  build({
    entryPoints: [file('app/browser.mjs')],
    outdir: file('dist/browser/'),
    bundle: true,
    format: 'iife',
    target: 'es2022',
    minify: true,
    write: false,
  }),
]);

const manifest = {
  id: '/',
  name: brand,
  short_name: brand,
  start_url: '/',
  scope: '/',
  display: 'standalone',
  theme_color: '#fbf7f9',
  background_color: '#fbf7f9',
  icons: [192, 512].map((size) => ({
    src: '/icons/stride-' + size + '.png', sizes: size + 'x' + size, type: 'image/png',
  })),
};

const assets = {
  ...pages,
  ...Object.fromEntries(fontAssets),
  ...Object.fromEntries(iconAssets),
  '/manifest.webmanifest': { type: 'application/manifest+json', body: JSON.stringify(manifest) },
  '/theme.js': { type: 'text/javascript; charset=utf-8', body: theme },
  '/app.js': { type: 'text/javascript; charset=utf-8', body: browserBuild.outputFiles.find((file) => file.path.endsWith('.js')).text },
  '/style.css': { type: 'text/css; charset=utf-8', body: [tokens, style, componentStyle, overviewStyle, nutritionStyle, workoutStyle, jobStyle, vocabularyStyle].join('\n') },
};

await build({
  entryPoints: [file('app/worker.mjs')],
  outfile: file('dist/server/index.js'),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  define: { __SITE_ASSETS__: JSON.stringify(assets) },
});
