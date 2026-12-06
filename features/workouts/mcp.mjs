import { uuidPattern } from '../../platform/input.mjs';
import { apiTool } from '../../platform/mcp/api-tool.mjs';
import { daySchema, objectSchema } from '../../platform/mcp/schema.mjs';
import { durationLimits, exerciseFormats, exerciseLimit, exerciseMetrics, exerciseNameLimit, noteLimit, resultStatuses, setsLimit, timePattern, workoutResultStatuses, workoutsApiPath } from './contract.mjs';

const readOnly = { readOnlyHint: true };
const write = { readOnlyHint: false, idempotentHint: true, openWorldHint: false };
const id = { type: 'string', pattern: uuidPattern };
const name = { type: 'string', minLength: 1, maxLength: exerciseNameLimit };
const notes = { type: 'string', maxLength: noteLimit };
const status = { type: 'string', enum: resultStatuses };
const nullable = (schema) => ({ anyOf: [schema, { type: 'null' }] });
const fields = (properties, required) => ({ ...objectSchema(properties), required });
const format = { type: 'string', enum: Object.keys(exerciseFormats), description: 'Exercise format. Use the catalog format for new rows and the stored format for existing rows.' };
const sets = {
  type: 'array', maxItems: setsLimit, items: {
    anyOf: Object.keys(exerciseFormats).map((key) => {
      const metrics = exerciseMetrics(key);
      return fields(Object.fromEntries(metrics.map(({ key, label, min, max, step, optional }) => {
        const schema = { type: step === 1 ? 'integer' : 'number', minimum: min, maximum: max, description: label };
        return [key, optional ? nullable(schema) : schema];
      })), metrics.filter(({ optional }) => !optional).map(({ key }) => key));
    }),
  },
};

function workoutInput(result) {
  const exercises = {
    type: 'array', maxItems: exerciseLimit, items: fields(
      { exercise_id: id, format, sets, notes, ...result && { outcome: status } },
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
  writePhase('plan', 'Set workout plan', 'Replaces the plan for one day. Provide each exercise’s sets using the fields for its format.'),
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
    description: 'Lists the account’s exercise catalog with IDs and formats for workout plans and results.',
    annotations: readOnly, inputSchema: objectSchema({}),
  }, (request) => request('/exercises')),
  apiTool(workoutsApiPath, {
    name: 'workouts_add_exercise', title: 'Add exercise',
    description: 'Adds an exercise to the catalog. Defaults to strength. Use distance for a run or assisted for a counterweight machine.',
    annotations: { ...write, idempotentHint: false }, inputSchema: fields({ name, format }, ['name']),
  }, (request, input) => request('/exercises', 'POST', input)),
  apiTool(workoutsApiPath, {
    name: 'workouts_update_exercise', title: 'Update exercise',
    description: 'Updates the name and optionally the format. Existing plans and results retain their saved format until explicitly edited.',
    annotations: write, inputSchema: fields({ id, name, format }, ['id', 'name']),
  }, (request, { id, name, format }) => request(exercisePath(id), 'PUT', { name, format })),
  apiTool(workoutsApiPath, {
    name: 'workouts_delete_exercise', title: 'Delete exercise',
    description: 'Removes an exercise from the catalog. Saved plans and results retain the exercise.',
    annotations: { ...write, destructiveHint: true }, inputSchema: objectSchema({ id }),
  }, (request, { id }) => request(exercisePath(id), 'DELETE')),
];
