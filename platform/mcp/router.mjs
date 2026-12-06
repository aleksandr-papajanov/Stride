import { headers, HttpError, json } from '../http.mjs';
import { serverName } from '../brand.mjs';
import { toolFailure } from './result.mjs';

const protocolVersion = '2026-07-28';

export function mcpRouter(tools, instructions) {
  const definitions = tools.map(({ call, ...definition }) => definition);
  const handlers = new Map(tools.map(({ name, call }) => [name, call]));
  return async (request, send, openDb) => {
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } });
    let message;
    try {
      message = await request.json();
    } catch {
      return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    }
    const id = message?.id ?? null;
    const respond = (result) => json({ jsonrpc: '2.0', id, result });
    const fail = (code, message) => json({ jsonrpc: '2.0', id, error: { code, message } });
    if (message?.jsonrpc !== '2.0' || typeof message.method !== 'string') return fail(-32600, 'Invalid request');
    if (!Object.hasOwn(message, 'id')) return new Response(null, { status: 202, headers });
    switch (message.method) {
      case 'server/discover':
        return respond({ supportedVersions: [protocolVersion], capabilities: { tools: {} }, instructions });
      case 'initialize':
        return respond({ protocolVersion, capabilities: { tools: {} }, serverInfo: { name: serverName, version: '1.0.0' }, instructions });
      case 'ping':
        return respond({});
      case 'tools/list':
        return respond({ tools: definitions });
      case 'tools/call': {
        const call = handlers.get(message.params?.name);
        if (!call) return respond(toolFailure('Unknown tool.'));
        try {
          return respond(await call(send, message.params.arguments ?? {}, openDb));
        } catch (error) {
          return respond(toolFailure(error instanceof HttpError ? error.message : 'The tool could not complete the request.'));
        }
      }
      default:
        return fail(-32601, 'Method not found');
    }
  };
}
