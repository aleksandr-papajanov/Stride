import { json } from '../../platform/http.mjs';
import { overviewApi } from './contract.mjs';
import { openOverview } from './service.mjs';

export const activityApi = {
  path: overviewApi,
  open: openOverview,
  routes: {
    '': {
      GET: ({ service, query }) => service.list(query.get('day')),
      POST: async ({ service, body }) => json(await service.create(await body()), 201),
    },
    '/view': {
      GET: ({ service, query }) => service.view(query.get('from'), query.get('to')),
    },
    '/batch': {
      POST: async ({ service, body }) => service.createBatch(await body()),
    },
    '/:id': {
      GET: ({ service, id }) => service.get(id),
      POST: async ({ service, id, body }) => service.create(await body(), id),
      PUT: async ({ service, id, body }) => service.update(id, await body()),
      DELETE: ({ service, id }) => service.remove(id),
    },
  },
};
