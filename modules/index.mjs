import { nutritionApi } from './nutrition/api.mjs';
import { nutritionMcp } from './nutrition/mcp.mjs';
import { workoutsApi } from './workouts/api.mjs';
import { workoutsMcp } from './workouts/mcp.mjs';

export const modules = [
  { slug: 'nutrition', title: 'Питание', api: nutritionApi, mcp: nutritionMcp },
  { slug: 'workouts', title: 'Тренировки', api: workoutsApi, mcp: workoutsMcp },
];
