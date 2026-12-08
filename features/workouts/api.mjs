import { allowMethods, featureApi, readId, readJson } from '../../platform/api.mjs';
import { HttpError, json } from '../../platform/http.mjs';
import { invalid, readName, requireDay, requireId, requireRange, requireRecord } from '../../platform/input.mjs';
import { readDateFilters, readFilter, readListQuery } from '../../platform/list-query.mjs';
import { defaultExerciseFormat, exerciseFormats, exerciseLimit, exerciseNameLimit, statusLabels, workoutKind, workoutRangeLimit, workoutsApiPath } from './contract.mjs';
import { prepareSession, prepareWorkout, readExerciseFormat, readWorkoutDetails } from './workout.mjs';
import { numberExercises, resultStatus } from './progress.mjs';

function dayOf(c) {
  const day = c.req.param('day');
  requireDay(day);
  return day;
}

function save(part) {
  return async (c) => {
    const day = dayOf(c);
    const { workouts } = c.var.db;
    const input = await readJson(c);
    const ids = Array.isArray(input?.exercises)
      ? input.exercises.slice(0, exerciseLimit).map((exercise) => exercise?.exercise_id).filter((id) => typeof id === 'string')
      : [];
    const [catalog, previous] = await Promise.all([workouts.exercisesByIds(ids), workouts.get(day)]);
    const shared = input?.details === undefined ? null : readWorkoutDetails(input.details);
    const phaseDetails = shared && part === 'result' && input.status === 'skipped'
      ? { ...shared, start_time: null, duration_minutes: null } : shared;
    return json(await workouts.save(day, part, prepareWorkout({ ...phaseDetails, ...input }, part, catalog, previous), shared));
  };
}

export const workoutsApi = featureApi(workoutsApiPath)
  .all('/exercises', allowMethods('GET', 'POST'))
  .get('/exercises', async (c) => json(await c.var.db.workouts.listExercises()))
  .post('/exercises', async (c) => {
    const input = await readJson(c);
    const name = readName(input?.name, exerciseNameLimit);
    const format = readExerciseFormat(input?.format === undefined ? defaultExerciseFormat : input.format);
    return json(await c.var.db.workouts.addExercise(name, format), 201);
  })
  .all('/exercises/list', allowMethods('GET'))
  .get('/exercises/list', async (c) => {
    const query = c.req.query();
    const format = readFilter(query.format, Object.keys(exerciseFormats), 'exercise format');
    return json(await c.var.db.workouts.exercisePage({ ...readListQuery(query), format }));
  })
  .all('/exercises/:id', allowMethods('GET', 'PUT', 'DELETE'))
  .get('/exercises/:id', async (c) => json(requireRecord(await c.var.db.workouts.exercise(readId(c)))))
  .put('/exercises/:id', async (c) => {
    const id = readId(c);
    const input = await readJson(c);
    const name = readName(input?.name, exerciseNameLimit);
    const format = input?.format === undefined ? null : readExerciseFormat(input.format);
    return json(requireRecord(await c.var.db.workouts.editExercise(id, name, format)));
  })
  .delete('/exercises/:id', async (c) => {
    const id = readId(c);
    await c.var.db.workouts.removeExercise(id);
    return json({ id });
  })
  .all('/view', allowMethods('GET'))
  .get('/view', async (c) => {
    const { from, to } = c.req.query();
    requireRange(from, to, workoutRangeLimit);
    const entries = await c.var.db.workouts.list(from, to);
    const totals = Object.fromEntries(entries.map(({ day, result }) => {
      const status = result?.status ?? 'planned';
      return [day, { [workoutKind]: { count: 1, status, statusLabel: statusLabels[status] } }];
    }));
    return json({ entries, totals });
  })
  .all('/list', allowMethods('GET'))
  .get('/list', async (c) => {
    const query = c.req.query();
    const status = readFilter(query.status, Object.keys(statusLabels), 'workout status');
    return json(await c.var.db.workouts.page({ ...readListQuery(query), ...readDateFilters(query), status }));
  })
  .all('/:day/plan', allowMethods('PUT'))
  .put('/:day/plan', save('plan'))
  .all('/:day/result', allowMethods('PUT'))
  .put('/:day/result', save('result'))
  .all('/:day/order', allowMethods('PATCH'))
  .patch('/:day/order', async (c) => {
    const day = dayOf(c);
    const { phase, exercise_ids } = (await readJson(c)) ?? {};
    if (phase !== 'plan' && phase !== 'result') throw invalid('Choose the plan or result.');
    if (!Array.isArray(exercise_ids) || exercise_ids.length > exerciseLimit || new Set(exercise_ids).size !== exercise_ids.length) {
      throw invalid('Provide an ordered list of unique exercise IDs.');
    }
    exercise_ids.forEach(requireId);
    return json(await c.var.db.workouts.changePhase(day, phase, (previous) => {
      const saved = requireRecord(previous[phase]);
      const exercises = new Map(saved.exercises.map((exercise) => [exercise.exercise_id, exercise]));
      if (exercise_ids.length !== exercises.size || !exercise_ids.every((id) => exercises.has(id))) {
        throw new HttpError(409, 'conflict', 'The exercise list changed. Refresh and reorder the current exercises.');
      }
      return { ...saved, exercises: numberExercises(exercise_ids.map((id) => exercises.get(id))) };
    }, true));
  })
  .all('/:day/result/exercises/:id', allowMethods('PATCH'))
  .patch('/:day/result/exercises/:id', async (c) => {
    const day = dayOf(c);
    const id = readId(c);
    const outcome = (await readJson(c))?.outcome;
    if (outcome !== 'completed' && outcome !== 'skipped') throw invalid('Choose Done or Skip.');
    return json(await c.var.db.workouts.changePhase(day, 'result', (previous) => {
      const planned = requireRecord(previous?.plan?.exercises.find(({ exercise_id }) => exercise_id === id));
      const existing = previous.result?.exercises ?? [];
      const recorded = existing.find(({ exercise_id }) => exercise_id === id);
      if (recorded?.outcome === outcome) return previous.result;
      if (recorded) throw new HttpError(409, 'conflict', 'This exercise is already logged. Open Edit actual to change it.');
      if (existing.length >= exerciseLimit) throw invalid('The workout already has the maximum number of recorded exercises.');
      const exercises = [...existing, {
        exercise_id: id, name: planned.name, format: planned.format ?? defaultExerciseFormat,
        position: existing.length + 1, outcome, sets: outcome === 'completed' ? planned.sets : [], notes: '',
      }];
      const details = {
        start_time: previous.result?.start_time ?? null,
        duration_minutes: previous.result?.duration_minutes ?? null,
        notes: previous.result?.notes ?? '',
      };
      return { status: resultStatus(previous.plan, exercises, details), ...details, exercises };
    }));
  })
  .all('/:day', allowMethods('GET', 'PUT', 'PATCH', 'DELETE'))
  .get('/:day', async (c) => {
    const day = dayOf(c);
    return json(await c.var.db.workouts.get(day) ?? { day, plan: null, result: null });
  })
  .put('/:day', async (c) => {
    const day = dayOf(c);
    const input = await readJson(c);
    const { workouts } = c.var.db;
    const ids = Array.isArray(input?.exercises)
      ? input.exercises.slice(0, exerciseLimit * 2).map((row) => row?.exercise_id).filter((id) => typeof id === 'string') : [];
    const [catalog, previous] = await Promise.all([workouts.exercisesByIds(ids), workouts.get(day)]);
    return json(await workouts.saveSession(day, prepareSession(input, catalog, previous)));
  })
  .patch('/:day', async (c) => {
    const day = dayOf(c);
    const { to } = (await readJson(c)) ?? {};
    requireDay(to);
    return json(requireRecord(await c.var.db.workouts.move(day, to)));
  })
  .delete('/:day', async (c) => {
    const day = dayOf(c);
    await c.var.db.workouts.remove(day);
    return json({ day });
  });
