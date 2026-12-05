import { entrySchema } from '../../shared/diary/contract.mjs';
import { diaryTools } from '../../shared/diary/tools.mjs';
import { durationLimits, workoutsApiPath } from './contract.mjs';

export const durationSchema = {
  type: 'integer',
  minimum: durationLimits.min,
  maximum: durationLimits.max,
  description: 'Количество в мин.',
};

export const workoutsTools = diaryTools({
  path: workoutsApiPath,
  items: entrySchema(durationSchema),
  subject: 'тренировки',
  listName: 'workouts_list_sessions',
  listTitle: 'Показать тренировки за день',
  addName: 'workouts_add_sessions',
  addTitle: 'Добавить тренировки',
});
