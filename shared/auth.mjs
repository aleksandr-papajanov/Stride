export function getOwner(request) {
  return request.headers.get('oai-authenticated-user-id');
}
