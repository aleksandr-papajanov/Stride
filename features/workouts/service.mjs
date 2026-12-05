import { invalid, readDatedBatch, readName, requireDay, requireId, requireOwner, requireRange, requireRecord } from '../../platform/input.mjs';
import { summarizeEntries } from '../../platform/daily-summary.mjs';
import { recordCreator } from '../../platform/storage/record-creation.mjs';
import { durationLimits, workoutBatchLimit, workoutKind, workoutNameLimit, workoutRangeLimit } from './contract.mjs';
import { workoutRepository } from './repository.mjs';

export function prepareWorkout(input) {
  const { kind = workoutKind, day, name, amount } = input ?? {};
  requireDay(day);
  if (kind !== workoutKind) throw invalid('В разделе тренировок можно сохранять только тренировки.');
  if (!Number.isInteger(amount) || amount < durationLimits.min || amount > durationLimits.max) {
    throw invalid('Укажи длительность целым числом от ' + durationLimits.min + ' до ' + durationLimits.max + ' минут.');
  }
  return { kind, day, name: readName(name, workoutNameLimit), amount };
}

export function openWorkouts(db, owner) {
  requireOwner(owner);
  const sessions = workoutRepository(db, owner);
  const create = recordCreator(sessions.recordCreation, workoutKind);
  return {
    listSessions(day) {
      if (day !== null) requireDay(day);
      return sessions.list(day ?? undefined, day ?? undefined);
    },
    async trainingView(from, to) {
      requireRange(from, to, workoutRangeLimit);
      return summarizeEntries(await sessions.list(from, to));
    },
    async getSession(id) {
      requireId(id);
      return requireRecord(await sessions.get(id));
    },
    recordSession(input, id) {
      return create.insert(prepareWorkout(input), id);
    },
    async recordSessions(input) {
      const { day, batchId, entries } = readDatedBatch(input, workoutBatchLimit);
      const rows = entries.map((entry) => prepareWorkout({ ...entry, day }));
      return { day, ...await create.insertBatch(batchId, rows) };
    },
    async changeSession(id, input) {
      requireId(id);
      return requireRecord(await sessions.update(id, prepareWorkout(input)));
    },
    async removeSession(id) {
      requireId(id);
      await sessions.remove(id);
      return { id };
    },
  };
}
