import { datePage } from '../../../platform/web/date-page.mjs';
import { durationLimits, workoutKind, workoutNameLimit, workoutsApiPath } from '../contract.mjs';

const unit = 'мин';
export const workoutsSection = {
  values: { kind: workoutKind, api: workoutsApiPath, nameMaxLength: workoutNameLimit, ...durationLimits },
  editor: new URL('editor.html', import.meta.url),
  stats: new URL('stats.html', import.meta.url),
};
export const workoutsWeekCount = { kind: workoutKind, label: 'Тренировки за 7 дней' };

export const workoutsPage = datePage({
  path: '/workouts',
  title: 'Тренировки',
  api: workoutsApiPath,
  sections: [workoutsSection],
  week: { kind: workoutKind, unit, label: 'мин тренировок', count: workoutsWeekCount },
});
