import { openEntries } from '../../shared/diary/entries.mjs';
import { JournalError } from '../../shared/diary/errors.mjs';
import { readBatch, readEntryName, requireDay, requireRange } from '../../shared/diary/validation.mjs';
import { summarizeEntries } from '../../shared/diary/summary.mjs';
import { durationLimits, workoutKind } from './contract.mjs';
import { workoutRepository } from './repository.mjs';

export function prepareWorkout(input) {
  const { kind = workoutKind, day, name, amount } = input ?? {};
  requireDay(day);
  if (kind !== workoutKind) throw new JournalError('invalid', 'В разделе тренировок можно сохранять только тренировки.');
  if (!Number.isInteger(amount) || amount < durationLimits.min || amount > durationLimits.max) {
    throw new JournalError('invalid', 'Укажи длительность целым числом от ' + durationLimits.min + ' до ' + durationLimits.max + ' минут.');
  }
  return { kind, day, name: readEntryName(name), amount };
}

export function openWorkouts(db, owner) {
  const sessions = openEntries(owner, workoutRepository(db, owner), workoutKind);
  return {
    listSessions(day) {
      if (day !== null) requireDay(day);
      return sessions.list(day ?? undefined, day ?? undefined);
    },
    async trainingView(from, to) {
      requireRange(from, to);
      return summarizeEntries(await sessions.list(from, to));
    },
    getSession: sessions.get,
    recordSession(input, id) {
      return sessions.insert(prepareWorkout(input), id);
    },
    async recordSessions(input) {
      const { day, batchId, entries } = readBatch(input);
      const rows = entries.map((entry) => prepareWorkout({ ...entry, day }));
      return { day, ...await sessions.insertBatch(batchId, rows) };
    },
    changeSession(id, input) {
      return sessions.update(id, prepareWorkout(input));
    },
    removeSession: sessions.remove,
  };
}
