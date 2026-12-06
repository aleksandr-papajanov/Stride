import { apiTool } from '../../platform/mcp/api-tool.mjs';
import { objectSchema } from '../../platform/mcp/schema.mjs';
import { idSchema } from './mcp-schemas.mjs';

export const readOnly = { readOnlyHint: true };
export const writes = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

export function itemTools(path, key, title, payload, { canCreate = true } = {}) {
  const byId = objectSchema({ id: idSchema });
  const idPath = (id) => '/' + encodeURIComponent(id);
  return [
    apiTool(path, {
      name: 'nutrition_get_' + key, title: 'Get ' + title, description: 'Returns details by ID.',
      annotations: readOnly, inputSchema: byId,
    }, (request, { id }) => request(idPath(id))),
    ...(canCreate ? [apiTool(path, {
      name: 'nutrition_add_' + key, title: 'Add ' + title,
      description: 'Creates an entry. Provide nutrition per 100 g for products and custom ingredients.',
      annotations: writes, inputSchema: payload,
    }, (request, input) => request('', 'POST', input))] : []),
    apiTool(path, {
      name: 'nutrition_update_' + key, title: 'Update ' + title,
      description: 'Replaces entry data by ID.',
      annotations: { ...writes, idempotentHint: true }, inputSchema: objectSchema({ id: idSchema, data: payload }),
    }, (request, { id, data }) => request(idPath(id), 'PUT', data)),
    apiTool(path, {
      name: 'nutrition_delete_' + key, title: 'Delete ' + title,
      description: 'Deletes the entry by ID.',
      annotations: { ...writes, destructiveHint: true, idempotentHint: true }, inputSchema: byId,
    }, (request, { id }) => request(idPath(id), 'DELETE')),
  ];
}
