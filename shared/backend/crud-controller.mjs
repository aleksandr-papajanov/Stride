import { getOwner } from '../auth.mjs';
import { headers, json } from '../http.mjs';
import { ResourceError } from './resource-error.mjs';

const errorStatus = { invalid: 400, unauthorized: 401, missing: 404 };

function methodNotAllowed(allow) {
  return Response.json({ error: 'Метод недоступен.' }, { status: 405, headers: { ...headers, Allow: allow } });
}

export function crudController(path, openService) {
  return {
    path,
    async handle(request, db, pathname) {
      try {
        const resource = openService(db, getOwner(request));
        const { method } = request;
        const collection = pathname === path;
        const id = collection ? undefined : pathname.slice(path.length + 1);
        if (method === 'GET') {
          if (!collection) return json(await resource.get(id));
          const day = new URL(request.url).searchParams.get('day') ?? undefined;
          return json(await resource.list(day));
        }

        const allow = collection ? 'GET, POST' : 'GET, POST, PUT, DELETE';
        if (!allow.split(', ').includes(method)) return methodNotAllowed(allow);
        if (request.headers.get('X-Forma-Request') !== '1') return json({ error: 'Недопустимый запрос.' }, 403);
        if (method === 'DELETE') return json(await resource.remove(id));

        const input = await request.json().catch(() => null);
        if (method === 'PUT') return json(await resource.update(id, input));
        return json(await resource.create(input, id), collection ? 201 : 200);
      } catch (error) {
        if (error instanceof ResourceError) return json({ error: error.message }, errorStatus[error.code]);
        throw error;
      }
    },
  };
}
