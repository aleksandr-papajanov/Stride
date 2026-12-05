export const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
export const mutationHeader = 'X-Forma-Request';

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function json(value, status = 200) {
  return Response.json(value, { status, headers });
}
