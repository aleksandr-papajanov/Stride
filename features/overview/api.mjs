import { allowMethods, featureApi, readDay, readId, readJson } from '../../platform/api.mjs';
import { summarizeEntries } from '../../platform/daily-summary.mjs';
import { json } from '../../platform/http.mjs';
import { readDatedBatch, requireDay, requireRange, requireRecord } from '../../platform/input.mjs';
import { jobsDay } from '../jobs/contract.mjs';
import { mealKind } from '../nutrition/contract.mjs';
import { addNutritionTotals, prepareMeal, preserveMealDetails, resolveMeal } from '../nutrition/meals.mjs';
import { sumNutrients } from '../nutrition/nutrients.mjs';
import { overviewApiPath, overviewBatchLimit, overviewRangeLimit, overviewSummaryPath } from './contract.mjs';

function phaseSummary(phase) {
  return phase && {
    start_time: phase.start_time,
    duration_minutes: phase.duration_minutes,
    exercise_count: phase.exercises.length,
  };
}

export const overviewSummaryApi = featureApi(overviewSummaryPath)
  .all('/', allowMethods('GET'))
  .get('/', async (c) => {
    const day = c.req.query('day');
    requireDay(day);
    const { jobs, meals, workouts } = c.var.db;
    const [food, workout, next, jobSummary] = await Promise.all([
      meals.list(day, day), workouts.get(day), workouts.nextPlan(day), jobs.summary(jobsDay()),
    ]);
    return json({
      day,
      nutrition: { count: food.length, ...sumNutrients(food.map(({ details }) => details.nutrition)) },
      workout: workout ? {
        status: workout.result?.status ?? 'planned',
        plan: phaseSummary(workout.plan),
        result: phaseSummary(workout.result),
      } : null,
      next_workout: next ? { day: next.day, ...phaseSummary(next.plan) } : null,
      jobs: jobSummary,
    });
  });

function prepareEntry(input) {
  return prepareMeal({ ...input, kind: input?.kind ?? mealKind });
}

export const overviewApi = featureApi(overviewApiPath)
  .all('/', allowMethods('GET', 'POST'))
  .get('/', async (c) => {
    const day = readDay(c);
    return json(await c.var.db.overview.list(day, day));
  })
  .post('/', async (c) => {
    const entry = prepareEntry(await readJson(c));
    return json(await c.var.db.meals.insert(entry), 201);
  })
  .all('/view', allowMethods('GET'))
  .get('/view', async (c) => {
    const { from, to } = c.req.query();
    requireRange(from, to, overviewRangeLimit);
    const entries = await c.var.db.overview.list(from, to);
    return json(addNutritionTotals(summarizeEntries(entries)));
  })
  .all('/batch', allowMethods('POST'))
  .post('/batch', async (c) => {
    const { day, batchId, entries } = readDatedBatch(await readJson(c), overviewBatchLimit);
    const rows = entries.map((entry) => prepareEntry({ ...entry, day }));
    return json({ day, ...await c.var.db.meals.insertBatch(batchId, rows) });
  })
  .all('/:id', allowMethods('GET', 'POST', 'PUT', 'DELETE'))
  .get('/:id', async (c) => json(requireRecord(await c.var.db.meals.get(readId(c)))))
  .post('/:id', async (c) => {
    const entry = prepareEntry(await readJson(c));
    return json(await c.var.db.meals.insert(entry, c.req.param('id')));
  })
  .put('/:id', async (c) => {
    const { db } = c.var;
    const id = readId(c);
    const entry = prepareEntry(await readJson(c));
    const previous = requireRecord(await db.meals.get(id));
    const updated = await resolveMeal(preserveMealDetails(entry, previous), db);
    return json(requireRecord(await db.meals.update(id, updated)));
  })
  .delete('/:id', async (c) => {
    const id = readId(c);
    await c.var.db.meals.remove(id);
    return json({ id });
  });
