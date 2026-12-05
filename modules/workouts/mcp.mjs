import { journalMcp } from '../../shared/journal-mcp.mjs';

export const workoutsMcp = journalMcp({
  kind: 'workout',
  subject: 'записи о тренировках',
  listName: 'workouts_list_sessions',
  listTitle: 'Показать тренировки за день',
  addName: 'workouts_add_sessions',
  addTitle: 'Добавить тренировки',
});
