import { invalid, requireId, requireRecord } from '../../platform/input.mjs';
import { defaultExerciseFormat, durationLimits, exerciseFormats, exerciseLimit, exerciseMetrics, noteLimit, resultStatuses, setsLimit, timePattern, workoutResultStatuses } from './contract.mjs';
import { resultStatus } from './progress.mjs';

const timeFormat = new RegExp(timePattern);

function notes(value = '') {
  if (typeof value !== 'string' || value.length > noteLimit) throw invalid('Notes must be at most ' + noteLimit + ' characters.');
  return value.trim();
}

function integer(value, maximum, label) {
  if (!Number.isInteger(value) || value < 1 || value > maximum) {
    throw invalid(label + ' must be a whole number from 1 to ' + maximum + '.');
  }
  return value;
}

function list(value, limit, label) {
  if (!Array.isArray(value) || value.length > limit) throw invalid(label + ' must be a list of at most ' + limit + ' items.');
  return value;
}

export function readExerciseFormat(format) {
  if (!Object.hasOwn(exerciseFormats, format)) throw invalid('Choose a valid exercise format.');
  return format;
}

function prepareSet(set, format) {
  const metrics = exerciseMetrics(format);
  if (!set || typeof set !== 'object' || Array.isArray(set)
      || Object.keys(set).some((key) => !metrics.some((metric) => metric.key === key))) {
    throw invalid('Use the fields for the selected exercise format.');
  }
  return Object.fromEntries(metrics.flatMap(({ key, label, min, max, step, optional }) => {
    const value = set[key];
    if (optional && value == null) return key === 'weight_kg' ? [[key, null]] : [];
    if (!Number.isFinite(value) || value < min || value > max || (step === 1 && !Number.isInteger(value))) {
      throw invalid(label + ' must be ' + (step === 1 ? 'a whole number ' : '') + 'from ' + min + ' to ' + max + '.');
    }
    return [[key, value]];
  }));
}

export function readWorkoutDetails(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid('Provide workout details.');
  const { duration_minutes = null, start_time = null } = input;
  if (start_time !== null && (typeof start_time !== 'string' || !timeFormat.test(start_time))) {
    throw invalid('Enter the start time in HH:MM format.');
  }
  const duration = duration_minutes === null ? null : integer(duration_minutes, durationLimits.max, 'Duration');
  return { start_time, duration_minutes: duration, notes: notes(input.notes) };
}

export function prepareWorkout(input, part, catalog, previous) {
  const { status, exercises } = input ?? {};
  const isResult = part === 'result';
  if (isResult && !workoutResultStatuses.includes(status)) throw invalid('Choose a workout result.');
  const details = readWorkoutDetails(input ?? {});
  const exercisesById = new Map(catalog.map((exercise) => [exercise.id, exercise]));
  const saved = new Map();
  const currentPhase = new Map((previous?.[part]?.exercises ?? []).map((exercise) => [exercise.exercise_id, exercise]));
  for (const phase of [previous?.plan, previous?.result]) {
    for (const exercise of phase?.exercises ?? []) {
      if (!saved.has(exercise.exercise_id)) saved.set(exercise.exercise_id, exercise);
    }
  }
  const seen = new Set();
  const rows = list(exercises, exerciseLimit, 'Exercises').map((exercise, index) => {
    const { exercise_id, outcome, sets } = exercise ?? {};
    requireId(exercise_id);
    if (seen.has(exercise_id)) throw invalid('Add each exercise once. Use individual sets for different weights or repetitions.');
    seen.add(exercise_id);
    const savedExercise = currentPhase.get(exercise_id) ?? saved.get(exercise_id);
    const catalogExercise = exercisesById.get(exercise_id);
    const name = requireRecord(currentPhase.get(exercise_id) ?? catalogExercise ?? savedExercise).name;
    const savedFormat = savedExercise ? savedExercise.format ?? defaultExerciseFormat : undefined;
    const catalogFormat = catalogExercise ? catalogExercise.format ?? defaultExerciseFormat : undefined;
    const format = readExerciseFormat(exercise.format === undefined
      ? savedFormat ?? catalogFormat : exercise.format);
    if (format !== catalogFormat && format !== savedFormat) {
      throw invalid('Choose the catalog format or the saved format for ' + name + '.');
    }
    if (isResult && !resultStatuses.includes(outcome)) throw invalid('Choose an outcome for ' + name + '.');
    const preparedSets = list(sets, setsLimit, 'Sets').map((set) => prepareSet(set, format));
    if (isResult && outcome === 'skipped' ? preparedSets.length > 0 : preparedSets.length === 0) {
      throw invalid('Skipped exercises have no sets. Other exercises need at least one set.');
    }
    const position = exercise.position === undefined ? index + 1 : integer(exercise.position, exercises.length, 'Position');
    return { exercise_id, name, format, position, ...isResult && { outcome }, sets: preparedSets, notes: notes(exercise.notes) };
  });
  if (new Set(rows.map(({ position }) => position)).size !== rows.length) {
    throw invalid('Exercise positions must be unique and consecutive.');
  }
  rows.sort((a, b) => a.position - b.position);
  if (isResult && status === 'skipped' && (details.duration_minutes !== null || details.start_time !== null || rows.some(({ outcome }) => outcome !== 'skipped'))) {
    throw invalid('A skipped workout can contain notes and skipped exercises only.');
  }
  if (rows.length === 0 && details.duration_minutes === null && !(isResult && status === 'skipped')) {
    throw invalid('Add an exercise or enter a workout duration.');
  }
  if (isResult && status === 'completed' && rows.some(({ outcome }) => outcome !== 'completed')) {
    throw invalid('Use Partially completed when an exercise is incomplete or skipped.');
  }
  return { ...isResult && { status }, ...details, exercises: rows };
}

export function prepareSession(input, catalog, previous) {
  const details = readWorkoutDetails(input?.details);
  const planRows = [];
  const resultRows = [];
  const ids = new Set();
  for (const row of list(input?.exercises, exerciseLimit * 2, 'Exercises')) {
    const { exercise_id, plan, result } = row ?? {};
    requireId(exercise_id);
    if (ids.has(exercise_id) || (!plan && !result)) throw invalid('Provide each exercise once with a plan or result.');
    ids.add(exercise_id);
    if (plan) planRows.push({ ...plan, exercise_id });
    if (result) resultRows.push({ ...result, exercise_id });
  }
  const skipped = input.skipped ?? false;
  if (typeof skipped !== 'boolean' || (skipped && resultRows.length)) throw invalid('A skipped workout cannot contain recorded exercises.');
  const plan = planRows.length || (!resultRows.length && !skipped && details.duration_minutes && !previous?.result)
    ? prepareWorkout({ ...details, exercises: planRows }, 'plan', catalog, previous) : null;
  const keepTimedResult = previous?.result && previous.result.status !== 'skipped'
    && !previous.result.exercises.length && details.duration_minutes;
  let result = null;
  if (skipped || resultRows.length || keepTimedResult) {
    const status = skipped ? 'skipped' : resultStatus(plan, resultRows, {});
    const timing = status === 'skipped' ? { start_time: null, duration_minutes: null } : details;
    result = prepareWorkout({ ...details, ...timing, status, exercises: resultRows }, 'result', catalog, previous);
  }
  return { details, plan, result, exercise_order: [...ids] };
}
