import { uuidPattern } from '../../platform/input.mjs';
import { apiTool } from '../../platform/mcp/api-tool.mjs';
import { daySchema, objectSchema } from '../../platform/mcp/schema.mjs';
import { durationLimits, exerciseLimit, exerciseNameLimit, noteLimit, repetitionLimit, resultStatuses, setsLimit, timePattern, weightLimit, workoutResultStatuses, workoutsApiPath } from './contract.mjs';

const readOnly = { readOnlyHint: true };
const write = { readOnlyHint: false, idempotentHint: true, openWorldHint: false };
const id = { type: 'string', pattern: uuidPattern };
const name = { type: 'string', minLength: 1, maxLength: exerciseNameLimit };
const notes = { type: 'string', maxLength: noteLimit };
const status = { type: 'string', enum: resultStatuses };
const nullable = (schema) => ({ anyOf: [schema, { type: 'null' }] });
const fields = (properties, required) => ({ ...objectSchema(properties), required });
const sets = {
  type: 'array', maxItems: setsLimit, items: fields({
    reps: { type: 'integer', minimum: 1, maximum: repetitionLimit },
    weight_kg: nullable({ type: 'number', minimum: 0, maximum: weightLimit, description: 'External load in kg. Omit or send null for bodyweight.' }),
  }, ['reps']),
};

function workoutInput(result) {
  const exercises = {
    type: 'array', maxItems: exerciseLimit, items: fields(
      { exercise_id: id, sets, notes, ...result && { outcome: status } },
      ['exercise_id', 'sets', ...result ? ['outcome'] : []],
    ),
  };
  return fields({
    day: daySchema,
    start_time: nullable({ type: 'string', pattern: timePattern }),
    duration_minutes: nullable({ type: 'integer', minimum: durationLimits.min, maximum: durationLimits.max }),
    exercises,
    notes,
    ...result && { status: { type: 'string', enum: workoutResultStatuses } },
  }, ['day', 'exercises', ...result ? ['status'] : []]);
}

const dayPath = (day) => '/' + encodeURIComponent(day);
const exercisePath = (id) => '/exercises/' + encodeURIComponent(id);

function writePhase(phase, title, description) {
  return apiTool(workoutsApiPath, {
    name: 'workouts_set_' + phase, title, description,
    annotations: write, inputSchema: workoutInput(phase === 'result'),
  }, (request, { day, ...workout }) => request(dayPath(day) + '/' + phase, 'PUT', workout));
}

export const workoutsTools = [
  apiTool(workoutsApiPath, {
    name: 'workouts_get_day', title: 'Get workout for a day',
    description: 'Returns the plan and the recorded result for one date.',
    annotations: readOnly, inputSchema: objectSchema({ day: daySchema }),
  }, (request, { day }) => request(dayPath(day))),
  apiTool(workoutsApiPath, {
    name: 'workouts_list_days', title: 'List workout days',
    description: 'Returns workout plans and results for a date range of up to 31 days.',
    annotations: readOnly, inputSchema: objectSchema({ from: daySchema, to: daySchema }),
  }, async (request, range) => (await request('/view?' + new URLSearchParams(range))).entries),
  writePhase('plan', 'Set workout plan', 'Replaces the plan for one day. Each exercise can have different reps and weight in every set.'),
  writePhase('result', 'Record workout result', 'Replaces the outcome for one day, keeping the plan. Use partial for unfinished workouts and skipped with an empty exercise list to record a missed workout.'),
  apiTool(workoutsApiPath, {
    name: 'workouts_mark_exercise', title: 'Mark a planned exercise',
    description: 'Marks an unlogged planned exercise done as planned or skipped. Other exercise results are preserved.',
    annotations: write,
    inputSchema: objectSchema({ day: daySchema, exercise_id: id, outcome: { type: 'string', enum: ['completed', 'skipped'] } }),
  }, (request, { day, exercise_id, outcome }) => request(
    dayPath(day) + '/result/exercises/' + encodeURIComponent(exercise_id), 'PATCH', { outcome },
  )),
  apiTool(workoutsApiPath, {
    name: 'workouts_delete_day', title: 'Delete workout day',
    description: 'Deletes the plan and result for the day.',
    annotations: { ...write, destructiveHint: true }, inputSchema: objectSchema({ day: daySchema }),
  }, (request, { day }) => request(dayPath(day), 'DELETE')),
  apiTool(workoutsApiPath, {
    name: 'workouts_list_exercises', title: 'List exercises',
    description: 'Lists the account’s exercise catalog with IDs for workout plans and results.',
    annotations: readOnly, inputSchema: objectSchema({}),
  }, (request) => request('/exercises')),
  apiTool(workoutsApiPath, {
    name: 'workouts_add_exercise', title: 'Add exercise',
    description: 'Adds an exercise such as Pull-up, Push-up, or Leg press to the catalog.',
    annotations: { ...write, idempotentHint: false }, inputSchema: objectSchema({ name }),
  }, (request, input) => request('/exercises', 'POST', input)),
  apiTool(workoutsApiPath, {
    name: 'workouts_update_exercise', title: 'Rename exercise',
    description: 'Renames an exercise in the catalog. Saved plans and results retain their saved names.',
    annotations: write, inputSchema: objectSchema({ id, name }),
  }, (request, { id, name }) => request(exercisePath(id), 'PUT', { name })),
  apiTool(workoutsApiPath, {
    name: 'workouts_delete_exercise', title: 'Delete exercise',
    description: 'Removes an exercise from the catalog. Saved plans and results retain the exercise.',
    annotations: { ...write, destructiveHint: true }, inputSchema: objectSchema({ id }),
  }, (request, { id }) => request(exercisePath(id), 'DELETE')),
];
