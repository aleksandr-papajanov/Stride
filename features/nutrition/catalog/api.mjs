import { allowMethods, featureApi, readId, readJson } from '../../../platform/api.mjs';
import { json } from '../../../platform/http.mjs';
import { requireRecord } from '../../../platform/input.mjs';
import { prepareProduct, prepareRecipe } from './validation.mjs';

function catalogApi(type, prepare) {
  return featureApi('/')
    .all('/', allowMethods('GET', 'POST'))
    .get('/', async (c) => json(await c.var.db[type].list()))
    .post('/', async (c) => {
      const { db } = c.var;
      const data = await prepare(await readJson(c), db);
      return json(await db[type].insert(data), 201);
    })
    .all('/:id', allowMethods('GET', 'PUT', 'DELETE'))
    .get('/:id', async (c) => json(requireRecord(await c.var.db[type].get(readId(c)))))
    .put('/:id', async (c) => {
      const { db } = c.var;
      const id = readId(c);
      const existing = requireRecord(await db[type].get(id));
      const data = await prepare(await readJson(c), db, existing);
      return json(requireRecord(await db[type].update(id, data)));
    })
    .delete('/:id', async (c) => {
      const id = readId(c);
      await c.var.db[type].remove(id);
      return json({ id });
    });
}

export const productsApi = catalogApi('products', prepareProduct);
export const recipesApi = catalogApi('recipes', prepareRecipe);
