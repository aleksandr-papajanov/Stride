import { Hono } from 'hono';
import { headers, HttpError, json, mutationHeader } from './http.mjs';
import { requireDay, requireId } from './input.mjs';

export function createApi() {
  const api = new Hono();
  api.notFound((c) => json({
    error: c.var.db ? 'Entry not found.' : 'Section not found.',
    code: 'missing',
  }, 404));
  api.onError((error, c) => {
    if (error instanceof HttpError) return json({ error: error.message, code: error.code }, error.status);
    console.error('API request failed', { method: c.req.method, errorType: error.name });
    return json({ error: 'The service is temporarily unavailable. Try again.', code: 'unavailable' }, 503);
  });
  return api;
}

export function featureApi(path) {
  return new Hono().basePath(path).use('*', async (c, next) => {
    if (!c.var.db) c.set('db', c.env.openDb());
    await next();
  });
}

export function allowMethods(...methods) {
  return async (c, next) => {
    const { method } = c.req.raw;
    if (!methods.includes(method)) {
      return Response.json({ error: 'Method not allowed.', code: 'method' }, {
        status: 405,
        headers: { ...headers, Allow: methods.join(', ') },
      });
    }
    if (method !== 'GET' && c.req.header(mutationHeader) !== '1') {
      return json({ error: 'Invalid request.', code: 'forbidden' }, 403);
    }
    await next();
  };
}

export function readJson(c) {
  return c.req.json().catch(() => null);
}

export function readId(c) {
  const id = c.req.param('id');
  requireId(id);
  return id;
}

export function readDay(c) {
  const day = c.req.query('day');
  if (day !== undefined) requireDay(day);
  return day;
}
