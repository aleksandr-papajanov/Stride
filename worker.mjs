const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function json(value, status = 200) {
  return Response.json(value, { status, headers });
}

function validEntry(entry) {
  if (!entry || !['food', 'workout'].includes(entry.kind)) return false;
  if (typeof entry.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.day)) return false;
  const date = new Date(entry.day + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== entry.day) return false;
  const isFood = entry.kind === 'food';
  return typeof entry.name === 'string' && entry.name.trim().length > 0 && entry.name.length <= 120
    && Number.isInteger(entry.amount) && entry.amount >= (isFood ? 0 : 1)
    && entry.amount <= (isFood ? 20000 : 1440);
}

async function handleEntries(request, db, path) {
  const owner = request.headers.get('oai-authenticated-user-id');
  if (!owner) return json({ error: 'Войди через ChatGPT, чтобы открыть дневник.' }, 401);
  if (request.method === 'GET' && path === '/api/entries') {
    const { results } = await db.prepare(
      'SELECT id, kind, day, name, amount FROM journal_entries WHERE owner_id = ? ORDER BY created_at, rowid'
    ).bind(owner).all();
    return json(results);
  }

  const id = path.slice('/api/entries/'.length);
  if (!path.startsWith('/api/entries/') || !uuid.test(id)) return json({ error: 'Запись не найдена.' }, 404);
  if (request.headers.get('X-Forma-Request') !== '1') return json({ error: 'Недопустимый запрос.' }, 403);
  if (request.method === 'DELETE') {
    await db.prepare('DELETE FROM journal_entries WHERE owner_id = ? AND id = ?').bind(owner, id).run();
    return json({ id });
  }
  if (request.method !== 'POST' && request.method !== 'PUT') return json({ error: 'Метод недоступен.' }, 405);

  const entry = await request.json().catch(() => null);
  if (!validEntry(entry)) return json({ error: 'Проверь дату, название и число.' }, 400);
  const { kind, day, amount } = entry;
  const name = entry.name.trim();
  if (request.method === 'POST') {
    await db.prepare(
      'INSERT INTO journal_entries (owner_id, id, kind, day, name, amount) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(owner_id, id) DO NOTHING'
    ).bind(owner, id, kind, day, name, amount).run();
  } else {
    const result = await db.prepare(
      'UPDATE journal_entries SET kind = ?, day = ?, name = ?, amount = ? WHERE owner_id = ? AND id = ?'
    ).bind(kind, day, name, amount, owner, id).run();
    if (!result.meta.changes) return json({ error: 'Запись уже удалена.' }, 404);
  }
  const saved = await db.prepare(
    'SELECT id, kind, day, name, amount FROM journal_entries WHERE owner_id = ? AND id = ?'
  ).bind(owner, id).first();
  return saved ? json(saved) : json({ error: 'Запись уже удалена.' }, 404);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) {
      try {
        return await handleEntries(request, env.DB, pathname);
      } catch {
        return json({ error: 'База данных недоступна. Попробуй ещё раз.' }, 503);
      }
    }
    const asset = Object.hasOwn(assets, pathname) ? assets[pathname] : null;
    if (!asset) return new Response('Not found', { status: 404, headers });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers });
    return new Response(request.method === 'HEAD' ? null : asset.body, {
      headers: { ...headers, 'Content-Type': asset.type },
    });
  },
};
