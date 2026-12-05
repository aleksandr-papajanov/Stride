const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function json(value, status = 200) {
  return Response.json(value, { status, headers });
}

function validDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

function validEntry(entry) {
  if (!entry || !['food', 'workout'].includes(entry.kind) || !validDay(entry.day)) return false;
  const isFood = entry.kind === 'food';
  return typeof entry.name === 'string' && entry.name.trim().length > 0 && entry.name.length <= 120
    && Number.isInteger(entry.amount) && entry.amount >= (isFood ? 0 : 1)
    && entry.amount <= (isFood ? 20000 : 1440);
}

function insertEntry(db, owner, id, entry) {
  return db.prepare(
    'INSERT INTO journal_entries (owner_id, id, kind, day, name, amount) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(owner_id, id) DO NOTHING'
  ).bind(owner, id, entry.kind, entry.day, entry.name.trim(), entry.amount);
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
    await insertEntry(db, owner, id, entry).run();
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

const protocolVersion = '2026-07-28';
const daySchema = { type: 'string', description: 'Дата дневника в формате YYYY-MM-DD, в часовом поясе пользователя.' };
const journalTools = [
  {
    name: 'list_journal_day',
    title: 'Показать дневник за день',
    description: 'Показывает еду и тренировки из личного дневника «Форма» за указанную дату.',
    annotations: { readOnlyHint: true },
    inputSchema: { type: 'object', properties: { day: daySchema }, required: ['day'], additionalProperties: false },
  },
  {
    name: 'add_journal_entries',
    title: 'Добавить записи в дневник',
    description: 'Добавляет еду и тренировки в личный дневник «Форма». Сначала покажи пользователю дату, позиции, порции, калории и длительность тренировок. Помечай оценочные калории и уточняй существенные пропуски. Вызывай инструмент после подтверждения пользователем. Для повтора того же вызова используй тот же batch_id.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        day: daySchema,
        batch_id: { type: 'string', description: 'Новый случайный UUID для каждой подтверждённой группы записей.' },
        entries: {
          type: 'array', minItems: 1, maxItems: 20,
          items: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: ['food', 'workout'] },
              name: { type: 'string', minLength: 1, maxLength: 120, description: 'Продукт с размером порции (например, «Рис варёный, 180 г») или вид тренировки.' },
              amount: { type: 'integer', minimum: 0, maximum: 20000, description: 'Калории для всей порции еды или длительность тренировки в минутах (от 1 до 1440).' },
            },
            required: ['kind', 'name', 'amount'],
            additionalProperties: false,
          },
        },
      },
      required: ['day', 'batch_id', 'entries'],
      additionalProperties: false,
    },
  },
];

function toolResult(value, isError = false) {
  return { content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }], isError };
}

async function batchEntryId(batchId, index) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(batchId.toLowerCase() + ':' + index));
  const hex = Array.from(new Uint8Array(hash).slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

async function callJournalTool(request, db, params) {
  const owner = request.headers.get('oai-authenticated-user-id');
  if (!owner) return toolResult('Войди через ChatGPT, чтобы открыть личный дневник.', true);
  const args = params?.arguments;
  if (!validDay(args?.day)) return toolResult('Укажи дату в формате YYYY-MM-DD.', true);
  if (params.name === 'list_journal_day') {
    const { results } = await db.prepare(
      'SELECT kind, name, amount FROM journal_entries WHERE owner_id = ? AND day = ? ORDER BY created_at, rowid'
    ).bind(owner, args.day).all();
    return toolResult({ day: args.day, entries: results });
  }
  if (params.name !== 'add_journal_entries') return toolResult('Неизвестный инструмент.', true);
  if (typeof args.batch_id !== 'string' || !uuid.test(args.batch_id)
      || !Array.isArray(args.entries) || args.entries.length < 1 || args.entries.length > 20) {
    return toolResult('Укажи UUID группы и от 1 до 20 записей.', true);
  }
  const entries = args.entries.map((entry) => ({ ...entry, day: args.day }));
  if (!entries.every(validEntry)) return toolResult('Проверь названия, калории и длительность. Записи не добавлены.', true);
  const ids = await Promise.all(entries.map((_, index) => batchEntryId(args.batch_id, index)));
  const results = await db.batch(entries.map((entry, index) => insertEntry(db, owner, ids[index], entry)));
  const added = results.reduce((total, result) => total + result.meta.changes, 0);
  return toolResult({ day: args.day, added, already_saved: entries.length - added });
}

async function handleMcp(request, db) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } });
  const message = await request.json().catch(() => null);
  const id = message?.id ?? null;
  const respond = (result) => json({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => json({ jsonrpc: '2.0', id, error: { code, message } });
  if (!message) return fail(-32700, 'Parse error');
  if (message.jsonrpc !== '2.0' || typeof message.method !== 'string') return fail(-32600, 'Invalid request');
  if (!Object.hasOwn(message, 'id')) return new Response(null, { status: 202, headers });
  switch (message.method) {
    case 'server/discover':
      return respond({ supportedVersions: [protocolVersion], capabilities: { tools: {} } });
    case 'initialize':
      return respond({ protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'forma', version: '1.0.0' } });
    case 'ping':
      return respond({});
    case 'tools/list':
      return respond({ tools: journalTools });
    case 'tools/call':
      try {
        return respond(await callJournalTool(request, db, message.params));
      } catch {
        return respond(toolResult('База данных недоступна. Повтори вызов с тем же batch_id.', true));
      }
    default:
      return fail(-32601, 'Method not found');
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/mcp') return handleMcp(request, env.DB);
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
