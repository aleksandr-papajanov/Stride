import { journalApi } from '../../shared/journal-api.mjs';

export const workoutsApi = journalApi('/api/workouts', 'workout');
