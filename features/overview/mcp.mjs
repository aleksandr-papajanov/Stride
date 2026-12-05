import { entrySchema } from '../../shared/diary/contract.mjs';
import { diaryTools } from '../../shared/diary/tools.mjs';
import { mealKind } from '../nutrition/contract.mjs';
import { caloriesSchema } from '../nutrition/mcp.mjs';
import { workoutKind } from '../workouts/contract.mjs';
import { durationSchema } from '../workouts/mcp.mjs';
import { overviewApi } from './contract.mjs';

export const overviewTools = diaryTools({
  path: overviewApi,
  items: {
    oneOf: [entrySchema(caloriesSchema, mealKind), entrySchema(durationSchema, workoutKind)],
  },
  subject: 'еду и тренировки',
  listName: 'list_journal_day',
  listTitle: 'Показать дневник за день',
  addName: 'add_journal_entries',
  addTitle: 'Добавить записи в дневник',
});
