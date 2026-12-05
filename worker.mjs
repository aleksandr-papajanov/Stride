import { modules } from './modules/index.mjs';
import { headers, json } from './shared/http.mjs';
import { journalApi } from './shared/journal-api.mjs';
import { journalMcp } from './shared/journal-mcp.mjs';
import { mcpRouter } from './shared/mcp-router.mjs';

const apis = [journalApi('/api/entries'), ...modules.map((module) => module.api)];
const overviewMcp = journalMcp({
  subject: 'еду и тренировки',
  listName: 'list_journal_day',
  listTitle: 'Показать дневник за день',
  addName: 'add_journal_entries',
  addTitle: 'Добавить записи в дневник',
});
const handleMcp = mcpRouter([overviewMcp, ...modules.map((module) => module.mcp)]);
const assets = __FORMA_ASSETS__;

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/mcp') return handleMcp(request, env.DB);
    if (pathname.startsWith('/api/')) {
      const api = apis.find(({ path }) => pathname === path || pathname.startsWith(path + '/'));
      if (!api) return json({ error: 'Раздел не найден.' }, 404);
      try {
        return await api.handle(request, env.DB, pathname);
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
