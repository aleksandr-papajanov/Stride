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
    'This ID is already in use for another entry. Refresh and check your saved entries.');
}

export function recordCreator(recordCreation, scope, { get, resolve }) {
  async function createEntries(operationId, entries) {
    const fingerprint = await hash(JSON.stringify(entries));
    const replay = async (operation) => {
      if (operation.fingerprint !== fingerprint) throw conflict();
      const saved = await Promise.all(entries.map(({ id }) => get(id)));
      return { entries: saved.filter(Boolean), added: operation.added, replayed: true };
    };

    let rows = entries;
    if (resolve) {
      const previous = await recordCreation.find(operationId);
      if (previous) return replay(previous);
      try {
        rows = await Promise.all(entries.map(resolve));
      } catch (error) {
        const concurrent = await recordCreation.find(operationId);
        if (concurrent) return replay(concurrent);
        throw error;
      }
    }

    const { operation, applied } = await recordCreation.record(operationId, fingerprint, JSON.stringify(rows), rows.length);
    if (!operation) throw conflict();
    if (!applied) return replay(operation);
    return { entries: rows, added: operation.added, replayed: false };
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
