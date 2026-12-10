import { drizzle } from 'drizzle-orm/d1';
import { jobRepository } from '../features/jobs/repository.mjs';
import { journalRepository } from '../features/journal/repository.mjs';
import { nutritionCatalog } from '../features/nutrition/catalog/repository.mjs';
import { resolveMeal } from '../features/nutrition/meals.mjs';
import { nutritionGoals } from '../features/nutrition/goals.mjs';
import { mealRepository } from '../features/nutrition/repository.mjs';
import { overviewRepository } from '../features/overview/repository.mjs';
import { vocabularyRepository } from '../features/vocabulary/repository.mjs';
import { workoutRepository } from '../features/workouts/repository.mjs';
import { requireOwner } from '../platform/input.mjs';

export function createDbContext(db, owner) {
  requireOwner(owner);
  const orm = drizzle(db);
  const catalog = nutritionCatalog(orm, owner);
  const resolve = (entry) => resolveMeal(entry, catalog);

  return {
    ...catalog,
    jobs: jobRepository(db, owner),
    journal: journalRepository(db, owner),
    goals: nutritionGoals(db, owner),
    meals: mealRepository(db, orm, owner, resolve),
    workouts: workoutRepository(db, owner),
    vocabulary: vocabularyRepository(db, owner),
    overview: overviewRepository(db, owner),
  };
}
