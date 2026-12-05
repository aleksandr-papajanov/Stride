import { journalMcp } from '../../shared/journal-mcp.mjs';

export const nutritionMcp = journalMcp({
  kind: 'food',
  subject: 'записи о питании',
  listName: 'nutrition_list_meals',
  listTitle: 'Показать питание за день',
  addName: 'nutrition_add_meals',
  addTitle: 'Добавить записи о питании',
});
