import { allowMethods, featureApi } from '../../platform/api.mjs';
import { json } from '../../platform/http.mjs';
import { invalid } from '../../platform/input.mjs';
import { journalPageSize } from './repository.mjs';

export const journalApi = featureApi('/api/overview/journal')
  .all('/', allowMethods('GET'))
  .get('/', async (c) => {
    const page = Number(c.req.query('page') ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger((page - 1) * journalPageSize)) {
      throw invalid('Enter a positive page number.');
    }
    return json(await c.var.db.journal.list(page));
  });
