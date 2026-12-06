import { headers } from '../http.mjs';

export function serveWeb(request, assets) {
  const { pathname } = new URL(request.url);
  const asset = Object.hasOwn(assets, pathname) ? assets[pathname] : null;
  if (!asset) return new Response('Not found', { status: 404, headers });
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers });
  const body = request.method === 'HEAD' ? null
    : asset.base64 ? Uint8Array.from(atob(asset.base64), (char) => char.charCodeAt(0)) : asset.body;
  return new Response(body, {
    headers: { ...headers, 'Content-Type': asset.type },
  });
}
