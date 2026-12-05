import { getOwner } from './auth.mjs';
import { openJournal, uuid, validEntry } from './db.mjs';
import { json } from './http.mjs';

export function journalApi(path, kind) {
  return {
    path,
    async handle(request, db, pathname) {
      const owner = getOwner(request);
      if (!owner) return json({ error: 'Войди через ChatGPT, чтобы открыть дневник.' }, 401);
      const journal = openJournal(db, owner, kind);
      if (request.method === 'GET' && pathname === path) return json(await journal.list());

      const id = pathname.slice(path.length + 1);
      if (!pathname.startsWith(path + '/') || !uuid.test(id)) return json({ error: 'Запись не найдена.' }, 404);
      if (request.headers.get('X-Forma-Request') !== '1') return json({ error: 'Недопустимый запрос.' }, 403);
      if (request.method === 'DELETE') {
        await journal.remove(id);
        return json({ id });
      }
      if (request.method !== 'POST' && request.method !== 'PUT') return json({ error: 'Метод недоступен.' }, 405);

      const entry = await request.json().catch(() => null);
      if (!validEntry(entry) || (kind && entry.kind !== kind)) return json({ error: 'Проверь вид записи, дату, название и число.' }, 400);
      if (request.method === 'POST') {
        await journal.insert(id, entry);
      } else {
        const result = await journal.update(id, entry);
        if (!result.meta.changes) return json({ error: 'Запись не найдена.' }, 404);
      }
      const saved = await journal.get(id);
      return saved ? json(saved) : json({ error: 'Запись не найдена.' }, 404);
    },
  };
}
