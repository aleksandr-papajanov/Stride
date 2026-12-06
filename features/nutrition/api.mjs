import { allowMethods, featureApi, readDay, readId, readJson } from '../../platform/api.mjs';
import { summarizeEntries } from '../../platform/daily-summary.mjs';
import { json } from '../../platform/http.mjs';
import { readDatedBatch, requireRange, requireRecord } from '../../platform/input.mjs';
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
  .all('/batch', allowMethods('POST'))
  .post('/batch', async (c) => {
    const { day, batchId, entries } = readDatedBatch(await readJson(c), mealBatchLimit);
    const rows = entries.map((entry) => prepareMeal({ ...entry, day }));
    return json({ day, ...await c.var.db.meals.insertBatch(batchId, rows) });
  })
  .all('/:id', allowMethods('GET', 'POST', 'PUT', 'DELETE'))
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
  .delete('/:id', async (c) => {
    const id = readId(c);
    await c.var.db.meals.remove(id);
    return json({ id });
  });
