import { journalRepository } from './journal-repository.mjs';
import { ResourceError } from './resource-error.mjs';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function isId(value) {
  return typeof value === 'string' && uuid.test(value);
}

function requireDay(day) {
  if (typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
    const date = new Date(day + 'T00:00:00Z');
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day) return;
  }
  throw new ResourceError('invalid', 'Укажи существующую дату в формате YYYY-MM-DD.');
}

function normalizeEntry(entry, scope) {
  const kind = entry?.kind === undefined ? scope : entry.kind;
  const { day, name, amount } = entry ?? {};
  requireDay(day);
  const isFood = kind === 'food';
  if ((!isFood && kind !== 'workout') || (scope && kind !== scope)
      || typeof name !== 'string' || !name.trim() || name.length > 120
      || !Number.isInteger(amount) || amount < (isFood ? 0 : 1) || amount > (isFood ? 20000 : 1440)) {
    throw new ResourceError('invalid', 'Проверь вид записи, название, калории и длительность.');
  }
  return { kind, day, name: name.trim(), amount };
}

function notFound() {
  return new ResourceError('missing', 'Запись не найдена.');
}

function requireId(id) {
  if (!isId(id)) throw notFound();
}

async function batchEntryId(batchId, index) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(batchId.toLowerCase() + ':' + index));
  const hex = Array.from(new Uint8Array(hash).slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function journalService(db, owner, kind) {
  if (!owner) throw new ResourceError('unauthorized', 'Войди через ChatGPT, чтобы открыть личный дневник.');
  const repository = journalRepository(db, owner, kind);

  async function get(id) {
    requireId(id);
    const entry = await repository.get(id);
    if (!entry) throw notFound();
    return entry;
  }

  return {
    list(day) {
      if (day !== undefined) requireDay(day);
      return repository.list(day);
    },
    get,
    async create(input, id = crypto.randomUUID()) {
      requireId(id);
      await repository.insert(id, normalizeEntry(input, kind));
      return get(id);
    },
    async update(id, input) {
      requireId(id);
      const saved = await repository.update(id, normalizeEntry(input, kind));
      if (!saved) throw notFound();
      return saved;
    },
    async remove(id) {
      requireId(id);
      await repository.remove(id);
      return { id };
    },
    async createBatch(day, batchId, input) {
      requireDay(day);
      if (!isId(batchId) || !Array.isArray(input) || input.length < 1 || input.length > 20) {
        throw new ResourceError('invalid', 'Укажи UUID группы и от 1 до 20 записей.');
      }
      const entries = input.map((entry) => normalizeEntry({ ...entry, day }, kind));
      const namespace = kind ? kind + ':' + batchId : batchId;
      const ids = await Promise.all(entries.map((_, index) => batchEntryId(namespace, index)));
      const added = await repository.insertBatch(ids, entries);
      return { day, added, already_saved: entries.length - added };
    },
  };
}
