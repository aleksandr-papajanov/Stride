import { allowMethods, featureApi, readId, readJson } from '../../platform/api.mjs';
import { headers, json } from '../../platform/http.mjs';
import { requireRecord } from '../../platform/input.mjs';
import { readFilter, readListQuery } from '../../platform/list-query.mjs';
import { jobsApiPath, jobsDay, readProfile, readProfileChanges, readVacancies, readVacancy, readVacancyChanges, readVacancyQuery } from './contract.mjs';

export const jobsApi = featureApi(jobsApiPath)
  .all('/profiles', allowMethods('GET', 'POST'))
  .get('/profiles', async (c) => json(await c.var.db.jobs.profiles()))
  .post('/profiles', async (c) => json(await c.var.db.jobs.saveProfile(null, readProfile(await readJson(c))), 201))
  .all('/profiles/list', allowMethods('GET'))
  .get('/profiles/list', async (c) => {
    const query = c.req.query();
    const active = readFilter(query.active, ['true', 'false'], 'profile activity filter');
    return json(await c.var.db.jobs.profilePage({ ...readListQuery(query), active }));
  })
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
    const id = readId(c);
    const { jobs } = c.var.db;
    const today = jobsDay();
    const { progress, details } = readVacancyChanges(await readJson(c), today);
    if (!Object.keys(details).length) return json(requireRecord(await jobs.patchVacancy(id, progress, today)));
    const previous = requireRecord(await jobs.vacancy(id));
    const vacancy = readVacancy({ ...previous, ...details });
    return json(await jobs.editVacancy(id, vacancy, previous, progress, today));
  })
  .delete('/vacancies/:id', async (c) => {
    await c.var.db.jobs.remove(readId(c));
    return json({ removed: true });
  });
