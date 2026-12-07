import { allowMethods, featureApi, readId, readJson } from '../../../platform/api.mjs';
import { json } from '../../../platform/http.mjs';
import { invalid, requireRecord } from '../../../platform/input.mjs';
import { readFilter, readListQuery } from '../../../platform/list-query.mjs';
import { wordPrefixSearch } from '../../../platform/storage/search-terms.mjs';
import { catalogNameLimit } from './contract.mjs';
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
    .all('/search', allowMethods('GET'))
    .get('/search', async (c) => {
      const query = c.req.query('q') ?? '';
      if (query.length > catalogNameLimit) throw invalid('Search must be at most ' + catalogNameLimit + ' characters.');
      return json(await c.var.db[type].search(wordPrefixSearch(query)));
    })
    .all('/list', allowMethods('GET'))
    .get('/list', async (c) => {
      const query = c.req.query();
      const hasUnit = readFilter(query.has_unit, ['true', 'false'], 'unit filter');
      const verified = type === 'products' ? readFilter(query.verified, ['true', 'false'], 'verified filter') : '';
      return json(await c.var.db[type].page({ ...readListQuery(query), hasUnit, verified }));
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
