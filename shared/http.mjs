export const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

export function json(value, status = 200) {
  return Response.json(value, { status, headers });
}
