import { datePage } from '../../../platform/web/date-page.mjs';
import { calorieLimits, mealKind, mealNameLimit, nutritionApiPath } from '../contract.mjs';

const unit = 'ккал';
export const nutritionSection = {
  values: { kind: mealKind, api: nutritionApiPath, nameMaxLength: mealNameLimit, ...calorieLimits },
  editor: new URL('editor.html', import.meta.url),
  stats: new URL('stats.html', import.meta.url),
};
export const nutritionWeek = { kind: mealKind, unit, label: 'ккал из еды' };

export const nutritionPage = datePage({
  path: '/nutrition',
  title: 'Питание',
  api: nutritionApiPath,
  sections: [nutritionSection],
  week: nutritionWeek,
});
