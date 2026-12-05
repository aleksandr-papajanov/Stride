import { headers, HttpError, json, mutationHeader } from './http.mjs';

export function apiRouter(resources) {
  return async (request, url, db, owner) => {
    const { pathname, searchParams } = url;
    const resource = resources.find(({ path }) => pathname === path || pathname.startsWith(path + '/'));
    if (!resource) return json({ error: 'Раздел не найден.', code: 'missing' }, 404);

    const { method } = request;
    const suffix = pathname.slice(resource.path.length);
    try {
      const service = resource.open(db, owner);
      const routes = resource.routes[suffix] ?? resource.routes['/:id'];
      if (!routes) return json({ error: 'Маршрут не найден.', code: 'missing' }, 404);
      if (!Object.hasOwn(routes, method)) {
        return Response.json({ error: 'Метод недоступен.', code: 'method' }, {
          status: 405,
          headers: { ...headers, Allow: Object.keys(routes).join(', ') },
        });
      }
      if (method !== 'GET' && request.headers.get(mutationHeader) !== '1') {
        return json({ error: 'Недопустимый запрос.', code: 'forbidden' }, 403);
      }

      const result = await routes[method]({
        service,
        query: searchParams,
        id: suffix.slice(1),
        body: () => request.json().catch(() => null),
      });
      return result instanceof Response ? result : json(result);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message, code: error.code }, error.status);
      console.error('API request failed', { method, path: resource.path, errorType: error?.name ?? 'UnknownError' });
      return json({ error: 'Сервис временно недоступен. Попробуй ещё раз.', code: 'unavailable' }, 503);
    }
  };
}
