import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('./', import.meta.url);
const files = [
  ['/', 'index.html', 'text/html; charset=utf-8'],
  ['/app.js', 'app.js', 'text/javascript; charset=utf-8'],
  ['/style.css', 'style.css', 'text/css; charset=utf-8'],
];
const assets = Object.fromEntries(await Promise.all(files.map(async ([path, file, type]) => [
  path, { type, body: await readFile(new URL('public/' + file, root), 'utf8') },
])));
const worker = await readFile(new URL('worker.mjs', root), 'utf8');
const output = new URL('dist/server/index.js', root);
await mkdir(dirname(fileURLToPath(output)), { recursive: true });
await writeFile(output, 'const assets = ' + JSON.stringify(assets) + ';\n' + worker);
