import { json } from '../../platform/http.mjs';
import { workoutsApiPath } from './contract.mjs';
import { openWorkouts } from './service.mjs';

export const workoutsApi = {
  path: workoutsApiPath,
  open: openWorkouts,
  routes: {
    '': {
      GET: ({ service, query }) => service.listSessions(query.get('day')),
      POST: async ({ service, body }) => json(await service.recordSession(await body()), 201),
    },
    '/view': {
      GET: ({ service, query }) => service.trainingView(query.get('from'), query.get('to')),
    },
    '/batch': {
      POST: async ({ service, body }) => service.recordSessions(await body()),
    },
    '/:id': {
      GET: ({ service, id }) => service.getSession(id),
      POST: async ({ service, id, body }) => service.recordSession(await body(), id),
      PUT: async ({ service, id, body }) => service.changeSession(id, await body()),
      DELETE: ({ service, id }) => service.removeSession(id),
    },
  },
};
