import { entrySchema } from '../../shared/diary/contract.mjs';
import { diaryTools } from '../../shared/diary/tools.mjs';
import { calorieLimits, nutritionApiPath } from './contract.mjs';

export const caloriesSchema = {
  type: 'integer',
  minimum: calorieLimits.min,
  maximum: calorieLimits.max,
  description: 'Количество в ккал.',
};

export const nutritionTools = diaryTools({
  path: nutritionApiPath,
  items: entrySchema(caloriesSchema),
  subject: 'записи о питании',
  listName: 'nutrition_list_meals',
  listTitle: 'Показать питание за день',
  addName: 'nutrition_add_meals',
  addTitle: 'Добавить записи о питании',
});
