import { headers, json } from './http.mjs';
import { toolFailure } from './journal-mcp.mjs';
import { serverName } from './brand.mjs';

const protocolVersion = '2026-07-28';

export function mcpRouter(groups) {
  const tools = groups.flatMap((group) => group.tools);
  const handlers = new Map(groups.flatMap((group) => group.tools.map((tool) => [tool.name, group.call])));
  return async (request, db) => {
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
        return respond({ protocolVersion, capabilities: { tools: {} }, serverInfo: { name: serverName, version: '1.0.0' } });
      case 'ping':
        return respond({});
      case 'tools/list':
        return respond({ tools });
      case 'tools/call': {
        const call = handlers.get(message.params?.name);
        if (!call) return respond(toolFailure('Неизвестный инструмент.'));
        try {
          return respond(await call(request, db, message.params));
        } catch {
          return respond(toolFailure('База данных недоступна. При повторе записи используй тот же batch_id.'));
        }
      }
      default:
        return fail(-32601, 'Method not found');
    }
  };
}
