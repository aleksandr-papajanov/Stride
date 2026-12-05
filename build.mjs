import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { overviewPage } from './features/overview/web.mjs';
import { nutritionPage } from './features/nutrition/web/page.mjs';
import { nutritionCatalogPage } from './features/nutrition/web/catalog-page.mjs';
import { workoutsPage } from './features/workouts/web/page.mjs';
import { buildPageAssets } from './platform/web/assets.mjs';

const root = new URL('./', import.meta.url);
const file = (path) => fileURLToPath(new URL(path, root));
const [pages, style, nutritionStyle, browserBuild] = await Promise.all([
  buildPageAssets([overviewPage, nutritionPage, workoutsPage, nutritionCatalogPage]),
  readFile(file('platform/web/style.css'), 'utf8'),
  readFile(file('features/nutrition/web/style.css'), 'utf8'),
  build({
    entryPoints: [file('browser.mjs')],
    outdir: file('dist/browser/'),
    bundle: true,
    format: 'iife',
    target: 'es2022',
    minify: true,
    write: false,
  }),
]);

const assets = {
  ...pages,
  '/app.js': { type: 'text/javascript; charset=utf-8', body: browserBuild.outputFiles.find((file) => file.path.endsWith('.js')).text },
  '/components.css': { type: 'text/css; charset=utf-8', body: browserBuild.outputFiles.find((file) => file.path.endsWith('.css')).text },
  '/style.css': { type: 'text/css; charset=utf-8', body: style + '\n' + nutritionStyle },
};

await build({
  entryPoints: [file('worker.mjs')],
  outfile: file('dist/server/index.js'),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  define: { __SITE_ASSETS__: JSON.stringify(assets) },
});
