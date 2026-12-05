import { invalid, readDatedBatch, requireDay, requireId, requireOwner, requireRange, requireRecord } from '../../platform/input.mjs';
import { summarizeEntries } from '../../platform/daily-summary.mjs';
import { recordCreator } from '../../platform/storage/record-creation.mjs';
import { addNutritionTotals, mealResolver, prepareMeal } from '../nutrition/meals.mjs';
import { prepareWorkout } from '../workouts/service.mjs';
import { mealKind } from '../nutrition/contract.mjs';
import { workoutKind } from '../workouts/contract.mjs';
import { overviewBatchLimit, overviewRangeLimit } from './contract.mjs';
import { overviewRepository } from './repository.mjs';

const prepareByKind = {
  [mealKind]: prepareMeal,
  [workoutKind]: prepareWorkout,
};

function prepareEntry(input) {
  const kind = input?.kind;
  if (typeof kind !== 'string' || !Object.hasOwn(prepareByKind, kind)) {
    throw invalid('Укажи тип записи: питание или тренировка.');
  }
  return prepareByKind[kind](input);
}

export function openOverview(db, owner) {
  requireOwner(owner);
  const overview = overviewRepository(db, owner);
  const resolve = mealResolver(db, owner);
  const create = recordCreator(overview.recordCreation, undefined, {
    needsResolution: (entry) => Boolean(entry.source), resolve, get: overview.get,
  });
  return {
    list(day) {
      if (day !== null) requireDay(day);
      return overview.list(day ?? undefined, day ?? undefined);
    },
    async view(from, to) {
      requireRange(from, to, overviewRangeLimit);
      return addNutritionTotals(summarizeEntries(await overview.list(from, to)));
    },
    async get(id) {
      requireId(id);
      return requireRecord(await overview.get(id));
    },
    create(input, id) {
      return create.insert(prepareEntry(input), id);
    },
    async createBatch(input) {
      const { day, batchId, entries } = readDatedBatch(input, overviewBatchLimit);
      const rows = entries.map((entry) => prepareEntry({ ...entry, day }));
      return { day, ...await create.insertBatch(batchId, rows) };
    },
    async update(id, input) {
      requireId(id);
      const prepared = prepareEntry(input);
      if (prepared.kind === mealKind && !prepared.source) {
        const previous = requireRecord(await overview.get(id));
        if (previous.details) {
          if (previous.amount !== prepared.amount) throw invalid('Измени калории вместе с КБЖУ.');
          prepared.details = previous.details;
        }
      }
      return requireRecord(await overview.update(id, await resolve(prepared)));
    },
    async remove(id) {
      requireId(id);
      await overview.remove(id);
      return { id };
    },
  };
}
