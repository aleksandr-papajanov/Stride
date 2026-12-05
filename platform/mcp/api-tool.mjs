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
