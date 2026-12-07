import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { migrations, statements } from './migrations.mjs';

const file = (path) => fileURLToPath(new URL('../' + path, import.meta.url));
const host = '127.0.0.1';
const port = 4178;

// Check the address before Miniflare can send internal requests to an existing listener.
const portCheck = createServer((socket) => socket.destroy());
try {
  await once(portCheck.listen({ host, port }), 'listening');
  await portCheck[Symbol.asyncDispose]();
} catch (error) {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(`Stride could not start because ${host}:${port} is already in use.`);
  console.error('Stop the previous dev server with Ctrl+C, or free the port, then run npm run dev again.');
  process.exit(1);
}

const worker = new Miniflare({
  host,
  port,
  compatibilityDate: '2026-07-01',
  modulesRoot: file('dist/server/'),
  modules: [
    {
      type: 'ESModule',
      path: file('dist/server/local-entry.mjs'),
      contents: `
        import app from './index.js';

        export default {
          fetch(request, env) {
            const { hostname, origin } = new URL(request.url);
            const caller = request.headers.get('Origin');
            if (hostname !== '${host}' || (caller && caller !== origin)) {
              return new Response(null, { status: 403 });
            }

            const headers = new Headers(request.headers);
            headers.set('oai-authenticated-user-id', 'stride-local');
            return app.fetch(new Request(request, { headers }), env);
          }
        };
      `,
    },
    { type: 'ESModule', path: file('dist/server/index.js') },
  ],
  d1Databases: { DB: 'stride-local' },
  d1Persist: file('.local/stride-current-d1'),
});

try {
  const db = await worker.getD1Database('DB');
  await db.prepare('CREATE TABLE IF NOT EXISTS local_migrations (tag TEXT PRIMARY KEY)').run();
  const { results } = await db.prepare('SELECT tag FROM local_migrations').all();
  const applied = new Set(results.map(({ tag }) => tag));
  for (const migration of migrations) {
    if (applied.has(migration.tag)) continue;
    await db.batch([
      ...statements(migration).map((sql) => db.prepare(sql)),
      db.prepare('INSERT INTO local_migrations (tag) VALUES (?)').bind(migration.tag),
    ]);
  }

  const address = await worker.ready;
  console.log('Stride: ' + address.origin + '/');
  console.log('Nutrition: ' + address.origin + '/nutrition');
  console.log('Products: ' + address.origin + '/nutrition/products');
  console.log('Recipes: ' + address.origin + '/nutrition/recipes');
  await new Promise((resolve) => {
    process.once('SIGINT', resolve);
    process.once('SIGTERM', resolve);
  });
} finally {
  await worker.dispose();
}
