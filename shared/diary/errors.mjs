import { HttpError } from '../../platform/http.mjs';

const statuses = { invalid: 400, unauthorized: 401, missing: 404, conflict: 409 };

export class JournalError extends HttpError {
  constructor(code, message) {
    super(statuses[code], code, message);
  }
}
