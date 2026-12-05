import { diaryPage } from '../../../shared/diary/web/pages.mjs';
import { calorieLimits, mealKind, nutritionApiPath } from '../contract.mjs';

const unit = 'ккал';
export const nutritionSection = {
  values: { kind: mealKind, api: nutritionApiPath, ...calorieLimits },
  editor: new URL('editor.html', import.meta.url),
  stats: new URL('stats.html', import.meta.url),
};
export const nutritionWeek = { kind: mealKind, unit, label: 'ккал из еды' };

export const nutritionPage = diaryPage({
  path: '/nutrition',
  title: 'Питание',
  api: nutritionApiPath,
  sections: [nutritionSection],
  week: nutritionWeek,
});
