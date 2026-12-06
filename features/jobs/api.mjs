import { allowMethods, featureApi, readId, readJson } from '../../platform/api.mjs';
import { headers, json } from '../../platform/http.mjs';
import { requireRecord } from '../../platform/input.mjs';
import { jobsApiPath, jobsDay, readProfile, readProfileChanges, readVacancies, readVacancyChanges, readVacancyQuery } from './contract.mjs';

export const jobsApi = featureApi(jobsApiPath)
  .all('/profiles', allowMethods('GET', 'POST'))
  .get('/profiles', async (c) => json(await c.var.db.jobs.profiles()))
  .post('/profiles', async (c) => json(await c.var.db.jobs.saveProfile(null, readProfile(await readJson(c))), 201))
  .all('/profiles/:id', allowMethods('GET', 'PUT', 'PATCH', 'DELETE'))
  .get('/profiles/:id', async (c) => json(requireRecord(await c.var.db.jobs.profile(readId(c)))))
  .put('/profiles/:id', async (c) => {
    const profile = readProfile(await readJson(c));
    return json(requireRecord(await c.var.db.jobs.saveProfile(readId(c), profile)));
  })
  .patch('/profiles/:id', async (c) => {
    const changes = readProfileChanges(await readJson(c));
    return json(requireRecord(await c.var.db.jobs.patchProfile(readId(c), changes)));
  })
  .delete('/profiles/:id', async (c) => {
    const profile = requireRecord(await c.var.db.jobs.removeProfile(readId(c)));
    return json({ id: profile.id, removed: true });
  })
  .all('/profiles/:id/cv', allowMethods('GET'))
  .get('/profiles/:id/cv', async (c) => {
    const pdf = requireRecord(await c.var.db.jobs.pdf(readId(c)));
    return new Response(Uint8Array.from(atob(pdf), (character) => character.charCodeAt(0)), {
      headers: { ...headers, 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="CV.pdf"' },
    });
  })
  .all('/vacancies', allowMethods('GET', 'POST'))
  .get('/vacancies', async (c) => json(await c.var.db.jobs.vacancies(readVacancyQuery(c.req.query()))))
  .post('/vacancies', async (c) => json(await c.var.db.jobs.addVacancies(readVacancies(await readJson(c))), 201))
  .all('/vacancies/:id', allowMethods('GET', 'PATCH', 'DELETE'))
  .get('/vacancies/:id', async (c) => json(requireRecord(await c.var.db.jobs.vacancy(readId(c)))))
  .patch('/vacancies/:id', async (c) => {
    const today = jobsDay();
    const changes = readVacancyChanges(await readJson(c), today);
    return json(requireRecord(await c.var.db.jobs.patchVacancy(readId(c), changes, today)));
  })
  .delete('/vacancies/:id', async (c) => {
    await c.var.db.jobs.remove(readId(c));
    return json({ removed: true });
  });
