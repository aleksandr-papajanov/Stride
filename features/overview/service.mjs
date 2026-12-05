import { prepareMeal } from '../nutrition/service.mjs';
import { prepareWorkout } from '../workouts/service.mjs';
import { mealKind } from '../nutrition/contract.mjs';
import { workoutKind } from '../workouts/contract.mjs';
import { openEntries } from '../../shared/diary/entries.mjs';
import { JournalError } from '../../shared/diary/errors.mjs';
import { readBatch, requireDay, requireRange } from '../../shared/diary/validation.mjs';
import { summarizeEntries } from '../../shared/diary/summary.mjs';
import { overviewRepository } from './repository.mjs';

const prepareByKind = {
  [mealKind]: prepareMeal,
  [workoutKind]: prepareWorkout,
};

function prepareEntry(input) {
  const kind = input?.kind;
  if (typeof kind !== 'string' || !Object.hasOwn(prepareByKind, kind)) {
    throw new JournalError('invalid', 'Укажи тип записи: питание или тренировка.');
  }
  return prepareByKind[kind](input);
}

export function openOverview(db, owner) {
  const diary = openEntries(owner, overviewRepository(db, owner));
  return {
    list(day) {
      if (day !== null) requireDay(day);
      return diary.list(day ?? undefined, day ?? undefined);
    },
    async view(from, to) {
      requireRange(from, to);
      return summarizeEntries(await diary.list(from, to));
    },
    get: diary.get,
    create(input, id) {
      return diary.insert(prepareEntry(input), id);
    },
    async createBatch(input) {
      const { day, batchId, entries } = readBatch(input);
      const rows = entries.map((entry) => prepareEntry({ ...entry, day }));
      return { day, ...await diary.insertBatch(batchId, rows) };
    },
    update(id, input) {
      return diary.update(id, prepareEntry(input));
    },
    remove: diary.remove,
  };
}
