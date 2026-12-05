import { HttpError, mutationHeader } from './http.mjs';

export function jsonClient({ path, send = (resource, options) => fetch(resource, options) }) {
  return async (suffix = '', method = 'GET', body) => {
    const headers = method === 'GET' ? {} : { [mutationHeader]: '1' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await send(path + suffix, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || data === null) {
      throw new HttpError(response.status, data?.code,
        data?.error ?? 'Не удалось связаться с сервером. Попробуй ещё раз.');
    }
    return data;
  };
}
