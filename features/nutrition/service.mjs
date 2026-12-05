import { invalid, readDatedBatch, requireDay, requireId, requireOwner, requireRange, requireRecord } from '../../platform/input.mjs';
import { summarizeEntries } from '../../platform/daily-summary.mjs';
import { recordCreator } from '../../platform/storage/record-creation.mjs';
import { mealBatchLimit, mealKind, mealRangeLimit } from './contract.mjs';
import { addNutritionTotals, mealResolver, prepareMeal } from './meals.mjs';
import { mealRepository } from './repository.mjs';

export function openNutrition(db, owner) {
  requireOwner(owner);
  const meals = mealRepository(db, owner);
  const resolve = mealResolver(db, owner);
  const create = recordCreator(meals.recordCreation, mealKind, {
    needsResolution: (entry) => Boolean(entry.source), resolve, get: meals.get,
  });
  return {
    listMeals(day) {
      if (day !== null) requireDay(day);
      return meals.list(day ?? undefined, day ?? undefined);
    },
    async nutritionView(from, to) {
      requireRange(from, to, mealRangeLimit);
      return addNutritionTotals(summarizeEntries(await meals.list(from, to)));
    },
    async getMeal(id) {
      requireId(id);
      return requireRecord(await meals.get(id));
    },
    addMeal(input, id) {
      return create.insert(prepareMeal(input), id);
    },
    async addMeals(input) {
      const { day, batchId, entries } = readDatedBatch(input, mealBatchLimit);
      const rows = entries.map((entry) => prepareMeal({ ...entry, day }));
      return { day, ...await create.insertBatch(batchId, rows) };
    },
    async changeMeal(id, input) {
      requireId(id);
      const prepared = prepareMeal(input);
      const previous = requireRecord(await meals.get(id));
      if (!prepared.source && previous.details) {
        if (previous.amount !== prepared.amount) throw invalid('Измени калории вместе с КБЖУ.');
        prepared.details = previous.details;
      }
      return requireRecord(await meals.update(id, await resolve(prepared)));
    },
    async removeMeal(id) {
      requireId(id);
      await meals.remove(id);
      return { id };
    },
  };
}
