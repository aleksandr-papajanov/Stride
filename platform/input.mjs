import { parseCalendarDay } from './calendar.mjs';
import { HttpError } from './http.mjs';

export const uuidPattern = '^[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$';
const uuid = new RegExp(uuidPattern);

export function invalid(message) {
  return new HttpError(400, 'invalid', message);
}

export function requireOwner(owner) {
  if (!owner) throw new HttpError(401, 'unauthorized', 'Войди через ChatGPT, чтобы открыть личные записи.');
}

export function requireRecord(record) {
  if (!record) throw new HttpError(404, 'missing', 'Запись не найдена.');
  return record;
}

export function requireId(id) {
  requireRecord(typeof id === 'string' && uuid.test(id));
}

export function requireDay(day) {
  const date = parseCalendarDay(day);
  if (date) return date;
  throw invalid('Укажи существующую дату в формате YYYY-MM-DD.');
}

export function readName(name, maxLength) {
  if (typeof name !== 'string' || name.length > maxLength || !name.trim()) {
    throw invalid('Укажи название длиной до ' + maxLength + ' символов.');
  }
  return name.trim();
}

export function readDatedBatch(input, limit) {
  const { day, batch_id: batchId, entries } = input ?? {};
  requireDay(day);
  if (typeof batchId !== 'string' || !uuid.test(batchId) || !Array.isArray(entries)
      || entries.length < 1 || entries.length > limit) {
    throw invalid('Укажи UUID группы и от 1 до ' + limit + ' записей.');
  }
  return { day, batchId, entries };
}

export function requireRange(from, to, limit) {
  const days = (requireDay(to) - requireDay(from)) / 86400000 + 1;
  if (days < 1 || days > limit) {
    throw invalid('Укажи период от 1 до ' + limit + ' дней.');
  }
}
