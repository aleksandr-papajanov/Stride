import { json } from '../../platform/http.mjs';
import { nutritionApiPath } from './contract.mjs';
import { openNutrition } from './service.mjs';

export const nutritionApi = {
  path: nutritionApiPath,
  open: openNutrition,
  routes: {
    '': {
      GET: ({ service, query }) => service.listMeals(query.get('day')),
      POST: async ({ service, body }) => json(await service.addMeal(await body()), 201),
    },
    '/view': {
      GET: ({ service, query }) => service.nutritionView(query.get('from'), query.get('to')),
    },
    '/batch': {
      POST: async ({ service, body }) => service.addMeals(await body()),
    },
    '/:id': {
      GET: ({ service, id }) => service.getMeal(id),
      POST: async ({ service, id, body }) => service.addMeal(await body(), id),
      PUT: async ({ service, id, body }) => service.changeMeal(id, await body()),
      DELETE: ({ service, id }) => service.removeMeal(id),
    },
  },
};
