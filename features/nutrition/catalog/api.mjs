import { json } from '../../../platform/http.mjs';
import { nutritionApiPath } from '../contract.mjs';
import { openCatalog } from './service.mjs';

function catalogApi(type) {
  return {
    path: nutritionApiPath + '/' + type,
    open: (db, owner) => openCatalog(db, owner, type),
    routes: {
      '': {
        GET: ({ service }) => service.list(),
        POST: async ({ service, body }) => json(await service.create(await body()), 201),
      },
      '/:id': {
        GET: ({ service, id }) => service.get(id),
        PUT: async ({ service, id, body }) => service.update(id, await body()),
        DELETE: ({ service, id }) => service.remove(id),
      },
    },
  };
}

export const productsApi = catalogApi('products');
export const recipesApi = catalogApi('recipes');
