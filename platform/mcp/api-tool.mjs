import { jsonClient } from '../client.mjs';
import { HttpError } from '../http.mjs';
import { toolFailure, toolResult } from './result.mjs';

export function apiTool(path, definition, run, retryHint = '') {
  return {
    ...definition,
    async call(send, input) {
      try {
        return toolResult(await run(jsonClient({ path, send }), input));
      } catch (error) {
        if (!(error instanceof HttpError)) throw error;
        return toolFailure(error.message + (error.status === 503 ? retryHint : ''));
      }
    },
  };
}

export function listTool(path, route, definition, defaults) {
  return apiTool(path, { ...definition, annotations: { readOnlyHint: true } }, (request, input) => {
    const query = new URLSearchParams(defaults);
    for (const key of Object.keys(definition.inputSchema.properties)) {
      if (input[key] !== undefined) query.set(key, input[key]);
    }
    return request(route + '?' + query);
  });
}
