import { HttpError } from '../http.mjs';
import { requireId } from '../input.mjs';

async function hash(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function batchEntryId(namespace, index) {
  const hex = await hash(namespace + ':' + index);
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join('-');
}

function conflict() {
  return new HttpError(409, 'conflict',
    'Этот идентификатор уже использован для другой записи. Обнови страницу и проверь сохранённые данные.');
}

export function recordCreator(recordCreation, scope, snapshot) {
  async function createEntries(operationId, entries) {
    const resolvesReferences = snapshot && entries.some(snapshot.needsResolution);
    const requestFingerprint = resolvesReferences ? await hash(JSON.stringify(entries)) : null;
    const replay = async (operation) => {
      if (operation.request_fingerprint !== requestFingerprint) throw conflict();
      const saved = await Promise.all(entries.map(({ id }) => snapshot.get(id)));
      return { entries: saved.filter(Boolean), added: operation.added, replayed: true };
    };

    let rows = entries;
    if (resolvesReferences) {
      const previous = await recordCreation.find(operationId);
      if (previous) return replay(previous);
      try {
        rows = await Promise.all(entries.map(snapshot.resolve));
      } catch (error) {
        const concurrent = await recordCreation.find(operationId);
        if (concurrent) return replay(concurrent);
        throw error;
      }
    }

    const payload = JSON.stringify(rows);
    const fingerprint = await hash(payload);
    const { operation, applied } = await recordCreation.record(operationId, fingerprint, payload, rows.length, requestFingerprint);
    if (!operation) throw conflict();
    if (resolvesReferences && !applied) return replay(operation);
    if (operation.fingerprint !== fingerprint || operation.request_fingerprint !== requestFingerprint) throw conflict();
    return { entries: rows, added: operation.added, replayed: !applied };
  }

  return {
    async insert(entry, id = crypto.randomUUID()) {
      requireId(id);
      const result = await createEntries('entry:' + id, [{ id, ...entry }]);
      return result.entries[0] ?? { id, replayed: true };
    },
    async insertBatch(batchId, entries) {
      const namespace = (scope ? scope + ':' : '') + batchId.toLowerCase();
      const rows = await Promise.all(entries.map(async (entry, index) => ({
        id: await batchEntryId(namespace, index),
        ...entry,
      })));
      return createEntries('batch:' + namespace, rows);
    },
  };
}
