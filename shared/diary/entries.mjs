import { JournalError } from './errors.mjs';
import { isEntryId } from './validation.mjs';

function notFound() {
  return new JournalError('missing', 'Запись не найдена.');
}

function requireId(id) {
  if (!isEntryId(id)) throw notFound();
}

async function hash(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function batchEntryId(namespace, index) {
  const hex = await hash(namespace + ':' + index);
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join('-');
}

export function openEntries(owner, repository, kind) {
  if (!owner) throw new JournalError('unauthorized', 'Войди через ChatGPT, чтобы открыть личный дневник.');

  async function createEntries(operationId, entries) {
    const payload = JSON.stringify(entries);
    const fingerprint = await hash(payload);
    const { operation, applied } = await repository.recordCreation(operationId, fingerprint, payload, entries.length);
    if (operation?.fingerprint !== fingerprint) {
      throw new JournalError('conflict', 'Этот идентификатор уже использован для другой записи. Обнови дневник и проверь сохранённые данные.');
    }
    return { entries, added: operation.added, replayed: !applied };
  }

  return {
    list: repository.list,
    async get(id) {
      requireId(id);
      const entry = await repository.get(id);
      if (!entry) throw notFound();
      return entry;
    },
    async insert(entry, id = crypto.randomUUID()) {
      requireId(id);
      const row = { id, ...entry };
      await createEntries('entry:' + id, [row]);
      return row;
    },
    async insertBatch(batchId, entries) {
      const namespace = (kind ? kind + ':' : '') + batchId.toLowerCase();
      const rows = await Promise.all(entries.map(async (entry, index) => ({
        id: await batchEntryId(namespace, index),
        ...entry,
      })));
      return createEntries('batch:' + namespace, rows);
    },
    async update(id, entry) {
      requireId(id);
      const saved = await repository.update(id, entry);
      if (!saved) throw notFound();
      return saved;
    },
    async remove(id) {
      requireId(id);
      await repository.remove(id);
      return { id };
    },
  };
}
