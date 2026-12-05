import { openEntries } from '../../shared/diary/entries.mjs';
import { JournalError } from '../../shared/diary/errors.mjs';
import { readBatch, readEntryName, requireDay, requireRange } from '../../shared/diary/validation.mjs';
import { summarizeEntries } from '../../shared/diary/summary.mjs';
import { calorieLimits, mealKind } from './contract.mjs';
import { mealRepository } from './repository.mjs';

export function prepareMeal(input) {
  const { kind = mealKind, day, name, amount } = input ?? {};
  requireDay(day);
  if (kind !== mealKind) throw new JournalError('invalid', 'В разделе питания можно сохранять только еду.');
  if (!Number.isInteger(amount) || amount < calorieLimits.min || amount > calorieLimits.max) {
    throw new JournalError('invalid', 'Укажи калории целым числом от ' + calorieLimits.min + ' до ' + calorieLimits.max + '.');
  }
  return { kind, day, name: readEntryName(name), amount };
}

export function openNutrition(db, owner) {
  const meals = openEntries(owner, mealRepository(db, owner), mealKind);
  return {
    listMeals(day) {
      if (day !== null) requireDay(day);
      return meals.list(day ?? undefined, day ?? undefined);
    },
    async calorieView(from, to) {
      requireRange(from, to);
      return summarizeEntries(await meals.list(from, to));
    },
    getMeal: meals.get,
    addMeal(input, id) {
      return meals.insert(prepareMeal(input), id);
    },
    async addMeals(input) {
      const { day, batchId, entries } = readBatch(input);
      const rows = entries.map((entry) => prepareMeal({ ...entry, day }));
      return { day, ...await meals.insertBatch(batchId, rows) };
    },
    changeMeal(id, input) {
      return meals.update(id, prepareMeal(input));
    },
    removeMeal: meals.remove,
  };
}
