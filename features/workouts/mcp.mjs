import { uuidPattern } from '../../platform/input.mjs';
import { apiTool, listTool } from '../../platform/mcp/api-tool.mjs';
import { daySchema, listSchema, objectSchema } from '../../platform/mcp/schema.mjs';
import { durationLimits, exerciseFormats, exerciseLimit, exerciseMetrics, exerciseNameLimit, noteLimit, resultStatuses, setsLimit, statusLabels, timePattern, workoutResultStatuses, workoutsApiPath } from './contract.mjs';

const readOnly = { readOnlyHint: true };
const write = { readOnlyHint: false, idempotentHint: true, openWorldHint: false };
const id = { type: 'string', pattern: uuidPattern };
const name = { type: 'string', minLength: 1, maxLength: exerciseNameLimit };
const notes = { type: 'string', maxLength: noteLimit };
const position = { type: 'integer', minimum: 1, maximum: exerciseLimit, description: 'One-based position in this phase. Omit to use the array index.' };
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
const sharedDetails = fields({
  start_time: nullable({ type: 'string', pattern: timePattern }),
  duration_minutes: nullable({ type: 'integer', minimum: durationLimits.min, maximum: durationLimits.max }),
  notes,
}, []);

function workoutInput(result) {
  const exercises = {
    type: 'array', maxItems: exerciseLimit, items: fields(
      { exercise_id: id, position, format, sets, notes, ...result && { outcome: status } },
      ['exercise_id', 'sets', ...result ? ['outcome'] : []],
    ),
  };
  return fields({
    day: daySchema,
    ...sharedDetails.properties,
    details: { ...sharedDetails, description: 'Shared workout metadata for both phases.' },
    exercises,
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
  listTool(workoutsApiPath, '/list', {
    name: 'workouts_list_days', title: 'List workout days',
    description: 'Lists 25 workout days per page. Search exercise names or notes and filter by date range and status. Use has_more to fetch the next page.',
    inputSchema: listSchema({ from: daySchema, to: daySchema, status: { type: 'string', enum: Object.keys(statusLabels) } }),
  }),
  writePhase('plan', 'Set workout plan', 'Replaces the plan for one day. Provide each exercise’s sets using the fields for its format.'),
  writePhase('result', 'Record workout result', 'Replaces the outcome for one day, keeping the plan. Use partial for unfinished workouts and skipped with an empty exercise list to record a missed workout.'),
  apiTool(workoutsApiPath, {
    name: 'workouts_save_day', title: 'Save a workout',
    description: 'Saves shared details and all exercises for one date in one operation. Read the day first when editing. An exercise can have planned sets, recorded sets or both. Array order sets the workout order.',
    annotations: write,
    inputSchema: fields({
      day: daySchema, details: sharedDetails, skipped: { type: 'boolean' },
      exercises: { type: 'array', maxItems: exerciseLimit * 2, items: fields({
        exercise_id: id,
        plan: nullable(fields({ format, sets, notes }, ['sets'])),
        result: nullable(fields({ format, sets, notes, outcome: status }, ['sets', 'outcome'])),
      }, ['exercise_id']) },
    }, ['day', 'details', 'exercises']),
  }, (request, { day, ...workout }) => request(dayPath(day), 'PUT', workout)),
  apiTool(workoutsApiPath, {
    name: 'workouts_reorder_exercises', title: 'Reorder workout exercises',
    description: 'Reorders one saved phase using the complete list of exercise IDs in the desired order. Preserves sets, notes and outcomes.',
    annotations: write,
    inputSchema: objectSchema({
      day: daySchema, phase: { type: 'string', enum: ['plan', 'result'] },
      exercise_ids: { type: 'array', uniqueItems: true, maxItems: exerciseLimit, items: id },
    }),
  }, (request, { day, phase, exercise_ids }) => request(dayPath(day) + '/order', 'PATCH', { phase, exercise_ids })),
  apiTool(workoutsApiPath, {
    name: 'workouts_move_day', title: 'Move a workout to another day',
    description: 'Moves the saved plan and result together, preserving their details. An occupied destination is rejected.',
    annotations: { ...write, idempotentHint: false },
    inputSchema: objectSchema({ day: daySchema, to: daySchema }),
  }, (request, { day, to }) => request(dayPath(day), 'PATCH', { to })),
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
  listTool(workoutsApiPath, '/exercises/list', {
    name: 'workouts_list_exercises', title: 'List exercises',
    description: 'Searches exercise names and filters by format, 25 per page. Use has_more to fetch the next page.',
    inputSchema: listSchema({ format }),
  }),
  apiTool(workoutsApiPath, {
    name: 'workouts_get_exercise', title: 'Get an exercise',
    description: 'Reads the name and format of an exercise by ID.',
    annotations: readOnly, inputSchema: objectSchema({ id }),
  }, (request, { id }) => request(exercisePath(id))),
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
