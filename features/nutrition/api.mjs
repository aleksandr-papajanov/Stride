import { allowMethods, featureApi, readDay, readId, readJson } from '../../platform/api.mjs';
import { summarizeEntries } from '../../platform/daily-summary.mjs';
import { json } from '../../platform/http.mjs';
import { invalid, readDatedBatch, requireDay, requireRange, requireRecord } from '../../platform/input.mjs';
import { readDateFilters, readFilter, readListQuery } from '../../platform/list-query.mjs';
import { productsApi, recipesApi } from './catalog/api.mjs';
import { productsPath, recipesPath } from './catalog/contract.mjs';
import { mealBatchLimit, mealRangeLimit, nutritionApiPath } from './contract.mjs';
import { addNutritionTotals, prepareMeal, preserveMealDetails, resolveMeal } from './meals.mjs';

export const nutritionApi = featureApi(nutritionApiPath)
  .route(productsPath, productsApi)
  .route(recipesPath, recipesApi)
  .all('/', allowMethods('GET', 'POST'))
  .get('/', async (c) => {
    const day = readDay(c);
    return json(await c.var.db.meals.list(day, day));
  })
  .post('/', async (c) => {
    const meal = prepareMeal(await readJson(c));
    return json(await c.var.db.meals.insert(meal), 201);
  })
  .all('/view', allowMethods('GET'))
  .get('/view', async (c) => {
    const { from, to } = c.req.query();
    requireRange(from, to, mealRangeLimit);
    const meals = await c.var.db.meals.list(from, to);
    return json(addNutritionTotals(summarizeEntries(meals)));
  })
  .all('/list', allowMethods('GET'))
  .get('/list', async (c) => {
    const query = c.req.query();
    const { day } = query;
    if (day !== undefined && (query.from !== undefined || query.to !== undefined)) {
      throw invalid('Choose one day or a date range.');
    }
    if (day !== undefined) requireDay(day);
    const dates = readDateFilters(day === undefined ? query : { from: day, to: day });
    const source = readFilter(query.source, ['manual', 'product', 'recipe'], 'meal source');
    const page = await c.var.db.meals.page({ ...readListQuery(query), ...dates, source });
    return json({ ...(day && { day }), ...page });
  })
  .all('/batch', allowMethods('POST'))
  .post('/batch', async (c) => {
    const { day, batchId, entries } = readDatedBatch(await readJson(c), mealBatchLimit);
    const rows = entries.map((entry) => prepareMeal({ ...entry, day }));
    return json({ day, ...await c.var.db.meals.insertBatch(batchId, rows) });
  })
  .all('/:id', allowMethods('GET', 'POST', 'PUT', 'PATCH', 'DELETE'))
  .get('/:id', async (c) => json(requireRecord(await c.var.db.meals.get(readId(c)))))
  .post('/:id', async (c) => {
    const meal = prepareMeal(await readJson(c));
    return json(await c.var.db.meals.insert(meal, c.req.param('id')));
  })
  .put('/:id', async (c) => {
    const { db } = c.var;
    const id = readId(c);
    const meal = prepareMeal(await readJson(c));
    const previous = requireRecord(await db.meals.get(id));
    const updated = await resolveMeal(preserveMealDetails(meal, previous), db);
    return json(requireRecord(await db.meals.update(id, updated)));
  })
  .patch('/:id', async (c) => {
    const id = readId(c);
    const { day } = (await readJson(c)) ?? {};
    requireDay(day);
    return json(requireRecord(await c.var.db.meals.move(id, day)));
  })
  .delete('/:id', async (c) => {
    const id = readId(c);
    await c.var.db.meals.remove(id);
    return json({ id });
  });
