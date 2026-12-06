export const workoutsApiPath = '/api/workouts';
export const workoutKind = 'workout';
export const durationLimits = Object.freeze({ min: 1, max: 1440 });
export const exerciseNameLimit = 120;
export const workoutRangeLimit = 31;
export const exerciseLimit = 50;
export const setsLimit = 50;
export const repetitionLimit = 1000;
export const weightLimit = 2000;
export const noteLimit = 2000;
export const timePattern = '^([01][0-9]|2[0-3]):[0-5][0-9]$';
export const resultStatuses = ['completed', 'partial', 'skipped'];
export const workoutResultStatuses = ['in_progress', ...resultStatuses];
export const statusLabels = Object.freeze({
  planned: 'Planned', in_progress: 'In progress', completed: 'Completed', partial: 'Partially completed', skipped: 'Skipped',
});
