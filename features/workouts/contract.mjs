export const workoutsApiPath = '/api/workouts';
export const workoutKind = 'workout';
export const durationLimits = Object.freeze({ min: 1, max: 1440 });
export const exerciseNameLimit = 120;
export const workoutRangeLimit = 31;
export const exerciseLimit = 50;
export const setsLimit = 50;
export const repetitionLimit = 1000;
export const weightLimit = 2000;
export const defaultExerciseFormat = 'strength';
export const workoutMetrics = {
  reps: { label: 'Reps', header: 'Reps', min: 1, max: repetitionLimit, step: 1 },
  weight_kg: { label: 'Weight, kg', header: 'Weight, kg', min: 0, max: weightLimit, step: 'any', optional: true },
  assistance_kg: { label: 'Assistance, kg', header: 'Assistance, kg', min: 0, max: weightLimit, step: 'any' },
  distance_km: { label: 'Distance, km', header: 'km', min: 0.001, max: 1000, step: 'any' },
  duration_seconds: { label: 'Time, sec', header: 'Time', min: 1, max: 86400, step: 1 },
};
export const exerciseFormats = {
  strength: { label: 'Reps and weight', fields: ['reps', 'weight_kg'] },
  bodyweight: { label: 'Bodyweight reps', fields: ['reps'] },
  assisted: { label: 'Reps and assistance', fields: ['reps', 'assistance_kg'] },
  distance: { label: 'Distance and optional time', fields: ['distance_km', 'duration_seconds'] },
  hold: { label: 'Timed hold', fields: ['duration_seconds'] },
};

export function exerciseMetrics(format = defaultExerciseFormat) {
  return exerciseFormats[format].fields.map((key) => ({
    key, ...workoutMetrics[key],
    ...(format === 'distance' && key === 'duration_seconds' && { optional: true }),
  }));
}
export const noteLimit = 2000;
export const timePattern = '^([01][0-9]|2[0-3]):[0-5][0-9]$';
export const resultStatuses = ['completed', 'partial', 'skipped'];
export const workoutResultStatuses = ['in_progress', ...resultStatuses];
export const statusLabels = Object.freeze({
  planned: 'Planned', in_progress: 'In progress', completed: 'Completed', partial: 'Partially completed', skipped: 'Skipped',
});
