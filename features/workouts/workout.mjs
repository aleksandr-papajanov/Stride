import { invalid, requireId, requireRecord } from '../../platform/input.mjs';
import { durationLimits, exerciseLimit, noteLimit, repetitionLimit, resultStatuses, setsLimit, timePattern, weightLimit, workoutResultStatuses } from './contract.mjs';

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

function prepareSet(set) {
  const { reps, weight_kg = null } = set ?? {};
  if (weight_kg !== null && (!Number.isFinite(weight_kg) || weight_kg < 0 || weight_kg > weightLimit)) {
    throw invalid('Enter a weight from 0 to ' + weightLimit + ' kg, or leave it blank for bodyweight.');
  }
  return { reps: integer(reps, repetitionLimit, 'Repetitions'), weight_kg };
}

export function prepareWorkout(input, part, catalog, previous) {
  const { status, duration_minutes = null, start_time = null, exercises } = input ?? {};
  const isResult = part === 'result';
  if (isResult && !workoutResultStatuses.includes(status)) throw invalid('Choose a workout result.');
  if (start_time !== null && (typeof start_time !== 'string' || !timeFormat.test(start_time))) {
    throw invalid('Enter the start time in HH:MM format.');
  }
  const duration = duration_minutes === null ? null : integer(duration_minutes, durationLimits.max, 'Duration');
  const names = new Map(catalog.map(({ id, name }) => [id, name]));
  for (const phase of [previous?.plan, previous?.result]) {
    for (const exercise of phase?.exercises ?? []) {
      if (!names.has(exercise.exercise_id)) names.set(exercise.exercise_id, exercise.name);
    }
  }
  for (const exercise of previous?.[part]?.exercises ?? []) names.set(exercise.exercise_id, exercise.name);
  const seen = new Set();
  const rows = list(exercises, exerciseLimit, 'Exercises').map((exercise) => {
    const { exercise_id, outcome, sets } = exercise ?? {};
    requireId(exercise_id);
    if (seen.has(exercise_id)) throw invalid('Add each exercise once. Use individual sets for different weights or repetitions.');
    seen.add(exercise_id);
    const name = requireRecord(names.get(exercise_id));
    if (isResult && !resultStatuses.includes(outcome)) throw invalid('Choose an outcome for ' + name + '.');
    const preparedSets = list(sets, setsLimit, 'Sets').map(prepareSet);
    if (isResult && outcome === 'skipped' ? preparedSets.length > 0 : preparedSets.length === 0) {
      throw invalid('Skipped exercises have no sets. Other exercises need at least one set.');
    }
    return { exercise_id, name, ...isResult && { outcome }, sets: preparedSets, notes: notes(exercise.notes) };
  });
  if (isResult && status === 'skipped' && (duration !== null || start_time !== null || rows.some(({ outcome }) => outcome !== 'skipped'))) {
    throw invalid('A skipped workout can contain notes and skipped exercises only.');
  }
  if (rows.length === 0 && duration === null && !(isResult && status === 'skipped')) {
    throw invalid('Add an exercise or enter a workout duration.');
  }
  if (isResult && status === 'completed' && rows.some(({ outcome }) => outcome !== 'completed')) {
    throw invalid('Use Partially completed when an exercise is incomplete or skipped.');
  }
  return { ...isResult && { status }, start_time, duration_minutes: duration, notes: notes(input?.notes), exercises: rows };
}
