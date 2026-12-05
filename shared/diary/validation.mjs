import { batchLimit, dayPattern, nameMaxLength, rangeLimit, uuidPattern } from './contract.mjs';
import { JournalError } from './errors.mjs';

const dayFormat = new RegExp(dayPattern);
const uuid = new RegExp(uuidPattern);

export function isEntryId(value) {
  return typeof value === 'string' && uuid.test(value);
}

export function requireDay(day) {
  if (typeof day === 'string' && dayFormat.test(day)) {
    const date = new Date(day + 'T00:00:00Z');
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day) return date;
  }
  throw new JournalError('invalid', 'Укажи существующую дату в формате YYYY-MM-DD.');
}

export function readEntryName(name) {
  if (typeof name !== 'string' || name.length > nameMaxLength || !name.trim()) {
    throw new JournalError('invalid', 'Укажи название длиной до ' + nameMaxLength + ' символов.');
  }
  return name.trim();
}

export function readBatch(input) {
  const { day, batch_id: batchId, entries } = input ?? {};
  requireDay(day);
  if (!isEntryId(batchId) || !Array.isArray(entries) || entries.length < 1 || entries.length > batchLimit) {
    throw new JournalError('invalid', 'Укажи UUID группы и от 1 до ' + batchLimit + ' записей.');
  }
  return { day, batchId, entries };
}

export function requireRange(from, to) {
  const days = (requireDay(to) - requireDay(from)) / 86400000 + 1;
  if (days < 1 || days > rangeLimit) {
    throw new JournalError('invalid', 'Укажи период от 1 до ' + rangeLimit + ' дней.');
  }
}
