import { allowMethods, featureApi } from '../../platform/api.mjs';
import { json } from '../../platform/http.mjs';
import { journalApiPath, readJournalQuery } from './contract.mjs';

export const journalApi = featureApi(journalApiPath)
  .all('/', allowMethods('GET'))
  .get('/', async (c) => {
    return json(await c.var.db.journal.list(readJournalQuery(c.req.query())));
  });
