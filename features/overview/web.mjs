import { diaryPage } from '../../shared/diary/web/pages.mjs';
import { nutritionSection, nutritionWeek } from '../nutrition/web/page.mjs';
import { workoutsSection, workoutsWeekCount } from '../workouts/web/page.mjs';
import { overviewApi } from './contract.mjs';

export const overviewPage = diaryPage({
  path: '/',
  title: 'Сводка',
  heading: 'Твой день',
  api: overviewApi,
  sections: [nutritionSection, workoutsSection],
  week: { ...nutritionWeek, count: workoutsWeekCount },
});
