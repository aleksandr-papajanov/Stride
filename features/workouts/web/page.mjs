import { diaryPage } from '../../../shared/diary/web/pages.mjs';
import { durationLimits, workoutKind, workoutsApiPath } from '../contract.mjs';

const unit = 'мин';
export const workoutsSection = {
  values: { kind: workoutKind, api: workoutsApiPath, ...durationLimits },
  editor: new URL('editor.html', import.meta.url),
  stats: new URL('stats.html', import.meta.url),
};
export const workoutsWeekCount = { kind: workoutKind, label: 'Тренировки за 7 дней' };

export const workoutsPage = diaryPage({
  path: '/workouts',
  title: 'Тренировки',
  api: workoutsApiPath,
  sections: [workoutsSection],
  week: { kind: workoutKind, unit, label: 'мин тренировок', count: workoutsWeekCount },
});
