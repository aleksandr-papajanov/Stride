import { headers } from '../http.mjs';

export function serveWeb(request, assets) {
  const { pathname } = new URL(request.url);
  const asset = Object.hasOwn(assets, pathname) ? assets[pathname] : null;
  if (!asset) return new Response('Not found', { status: 404, headers });
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers });
  return new Response(request.method === 'HEAD' ? null : asset.body, {
    headers: { ...headers, 'Content-Type': asset.type },
  });
}
