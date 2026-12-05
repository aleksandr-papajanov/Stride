import { mutationHeader } from '../../platform/http.mjs';

export class JournalApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function journalClient({ path, send = (resource, options) => fetch(resource, options) }) {
  async function request(suffix, method = 'GET', body) {
    const headers = method === 'GET' ? {} : { [mutationHeader]: '1' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await send(path + suffix, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || data === null) {
      throw new JournalApiError(response.status, data?.code,
        data?.error ?? 'Не удалось связаться с дневником. Попробуй ещё раз.');
    }
    return data;
  }

  return {
    listDay(day) {
      return request('?' + new URLSearchParams({ day }));
    },
    view(from, to) {
      return request('/view?' + new URLSearchParams({ from, to }));
    },
    createEntries(batch) {
      return request('/batch', 'POST', batch);
    },
    update(id, entry) {
      return request('/' + encodeURIComponent(id), 'PUT', entry);
    },
    remove(id) {
      return request('/' + encodeURIComponent(id), 'DELETE');
    },
  };
}
