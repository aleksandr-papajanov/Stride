import { journalApi } from '../../shared/journal-api.mjs';

export const nutritionApi = journalApi('/api/nutrition', 'food');
