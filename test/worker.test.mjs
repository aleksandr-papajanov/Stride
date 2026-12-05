import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import worker from '../dist/server/index.js';
import { applySqliteMigration, migrations } from './migrations.mjs';

const day = '2026-12-05';
const food = { kind: 'food', name: 'Овсянка', amount: 350 };
const workout = { kind: 'workout', name: 'Ходьба', amount: 20 };

function openWorker(t, seed = () => {}) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  for (const migration of migrations.slice(0, -1)) applySqliteMigration(sqlite, migration);
  seed(sqlite);
  applySqliteMigration(sqlite, migrations.at(-1));
  const DB = {
    prepare(sql) {
      return {
        bind(...values) {
          const statement = sqlite.prepare(sql);
          return {
            first: () => statement.get(...values),
            all: () => ({ results: statement.all(...values) }),
            run: () => statement.run(...values),
          };
        },
      };
    },
    batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map((statement) => statement.all());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };

  function fetch(path, { method = 'GET', owner = 'test-owner', body, mutation = true } = {}) {
    const headers = {};
    if (owner) headers['oai-authenticated-user-id'] = owner;
    if (mutation) headers['X-Forma-Request'] = '1';
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return worker.fetch(new Request('https://stride.test' + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    }), { DB });
  }
  async function api(path, options) {
    const response = await fetch(path, options);
    return { status: response.status, data: await response.json() };
  }
  async function rpc(method, params, owner) {
    const { data } = await api('/mcp', { method: 'POST', owner, body: { jsonrpc: '2.0', id: 1, method, params } });
    return data.result;
  }
  return { api, fetch, rpc, sqlite };
}

function batch(entries, batchId = crypto.randomUUID(), date = day) {
  return { day: date, batch_id: batchId, entries };
}

function toolArgs(name, args) {
  return { name, arguments: args };
}

const add = (body) => ({ method: 'POST', body });

test('serves existing pages with their own entry contract', async (t) => {
  const app = openWorker(t);
  for (const [page, kind, max] of [['/nutrition/', 'food', 20000], ['/workouts', 'workout', 1440]]) {
    const html = await (await app.fetch(page)).text();
    assert.match(html, new RegExp('data-week-kind="' + kind + '"'));
    assert.match(html, new RegExp('max="' + max + '"'));
    assert.doesNotMatch(html, /{{\w+}}/);
  }
  assert.equal((await app.fetch('/')).status, 200);
  assert.equal((await app.fetch('/app.js')).status, 200);
});

test('both clients use the same schema, mutation, permissions and weekly view', async (t) => {
  const app = openWorker(t);
  assert.deepEqual((await app.rpc('server/discover')).supportedVersions, ['2026-07-28']);
  const { tools } = await app.rpc('tools/list');
  assert.equal(tools.length, 6);
  const items = tools.find(({ name }) => name === 'add_journal_entries').inputSchema.properties.entries.items;
  assert.equal(items.oneOf.find(({ properties }) => properties.kind.enum[0] === 'workout').properties.amount.maximum, 1440);

  const invalid = batch([{ ...workout, amount: 1441 }]);
  assert.equal((await app.api('/api/entries/batch', add(invalid))).status, 400);
  assert.equal((await app.rpc('tools/call', toolArgs('add_journal_entries', invalid))).isError, true);
  assert.equal((await app.api('/api/nutrition/batch', add(batch([workout])))).status, 400);

  const good = batch([food, workout]);
  const result = await app.rpc('tools/call', toolArgs('add_journal_entries', good));
  assert.deepEqual(JSON.parse(result.content[0].text), { day, added: 2, already_saved: 0 });
  assert.equal((await app.api('/api/nutrition/batch', add(batch([{ name: 'Суп', amount: 150 }])))).status, 200);
  assert.equal((await app.api('/api/nutrition/batch', add(batch([food], undefined, '2026-11-28')))).status, 200);

  const url = '/api/entries/view?from=2026-11-29&to=' + day;
  const { data: view } = await app.api(url);
  assert.equal(view.entries.length, 3);
  assert.deepEqual(view.totals, { [day]: { food: { count: 2, amount: 500 }, workout: { count: 1, amount: 20 } } });
  assert.deepEqual((await app.api(url, { owner: 'other' })).data, { entries: [], totals: {} });
  assert.equal((await app.api(url, { owner: null })).status, 401);
  assert.equal((await app.api('/api/entries/batch', { ...add(good), mutation: false })).status, 403);
  const denied = await app.rpc('tools/call', toolArgs('add_journal_entries', good), null);
  assert.equal(denied.isError, true);

  const { id } = view.entries.find(({ kind }) => kind === 'workout');
  assert.equal((await app.api('/api/nutrition/' + id)).status, 404);
  assert.equal((await app.api('/api/workouts/' + id, { method: 'PUT', body: { ...workout, day, amount: 30 } })).status, 200);
  const listed = await app.rpc('tools/call', toolArgs('workouts_list_sessions', { day }));
  assert.deepEqual(JSON.parse(listed.content[0].text).entries, [{ ...workout, amount: 30 }]);
  assert.equal((await app.api('/api/entries/' + id, { method: 'DELETE', owner: 'other' })).status, 200);
  assert.equal((await app.api('/api/entries/' + id)).status, 200);
  assert.equal((await app.api('/api/workouts/' + id, { method: 'DELETE' })).status, 200);
  assert.equal((await app.api('/api/entries/' + id)).status, 404);
  assert.equal((await app.api('/api/entries/view?from=2026-11-01&to=' + day)).status, 400);
});

test('racing writes, cross-client replay and edited replays leave a single complete batch', async (t) => {
  const app = openWorker(t);
  const input = batch([food, workout]);
  const [http, mcp] = await Promise.all([
    app.api('/api/entries/batch', add(input)),
    app.rpc('tools/call', toolArgs('add_journal_entries', input)),
  ]);
  assert.equal(http.status, 200);
  const { replayed, entries } = http.data;
  assert.equal(JSON.parse(mcp.content[0].text).added, replayed ? 2 : 0);
  assert.equal((await app.api('/api/entries/batch', add(input))).data.replayed, true);
  assert.equal((await app.api('/api/entries/batch', add({ ...input, entries: [workout, food] }))).status, 409);
  const changed = await app.rpc('tools/call', toolArgs('add_journal_entries', { ...input, entries: [food, workout, food] }));
  assert.equal(changed.isError, true);
  assert.equal((await app.api('/api/entries?day=' + day)).data.length, 2);

  const removed = await app.api('/api/entries/' + entries[0].id, { method: 'DELETE' });
  assert.equal(removed.status, 200);
  assert.equal((await app.api('/api/entries/batch', add(input))).data.replayed, true);
  assert.equal((await app.api('/api/entries/' + entries[0].id)).status, 404);
  assert.equal((await app.api('/api/entries/batch', { ...add(input), owner: 'other' })).data.replayed, false);
});

test('a failed SQL insert rolls back both the journal entries and the operation key', async (t) => {
  const app = openWorker(t);
  app.sqlite.exec(
    "CREATE TRIGGER reject_workout BEFORE INSERT ON workout_sessions " +
      "BEGIN SELECT RAISE(ABORT, 'test rejection'); END"
  );
  const input = batch([food, workout]);
  assert.equal((await app.api('/api/entries/batch', add(input))).status, 503);
  assert.deepEqual((await app.api('/api/entries?day=' + day)).data, []);
  assert.equal(app.sqlite.prepare('SELECT count(*) AS count FROM journal_operations').get().count, 0);
  app.sqlite.exec('DROP TRIGGER reject_workout');
  assert.equal((await app.api('/api/entries/batch', add(input))).data.added, 2);
});

test('migration preserves existing rows, legacy routes and legacy MCP operation IDs', async (t) => {
  const singleId = crypto.randomUUID();
  const batchId = '791ce646-204d-4973-9359-c3064e20a137';
  // This is the deterministic entry ID emitted by the previous worker for this batch's first item.
  const legacyBatchEntry = '3aac5968-180a-1e97-8cf3-64df9c66de57';
  const app = openWorker(t, (sqlite) => {
    const insert = sqlite.prepare('INSERT INTO journal_entries (owner_id, id, kind, day, name, amount) VALUES (?, ?, ?, ?, ?, ?)');
    insert.run('test-owner', singleId, food.kind, day, food.name, food.amount);
    insert.run('test-owner', legacyBatchEntry, workout.kind, day, workout.name, workout.amount);
  });
  const path = '/api/nutrition/' + singleId;
  assert.equal((await app.api(path, add({ ...food, day }))).data.id, singleId);
  assert.equal((await app.api(path, add({ ...food, day, amount: 400 }))).status, 409);
  const changedBatch = await app.rpc('tools/call', toolArgs('add_journal_entries', batch([workout, food], batchId)));
  assert.equal(changedBatch.isError, true);
  const oldBatch = await app.rpc('tools/call', toolArgs('add_journal_entries', batch([workout], batchId)));
  assert.deepEqual(JSON.parse(oldBatch.content[0].text), { day, added: 0, already_saved: 1 });
  assert.equal((await app.api('/api/entries?day=' + day)).data.length, 2);
  assert.equal((await app.api('/api/nutrition', add({ ...food, day }))).status, 201);
});

test('nutrition and workouts own separate scoped tools and contribute to the overview', async (t) => {
  const app = openWorker(t);
  const batchId = crypto.randomUUID();
  const { tools } = await app.rpc('tools/list');
  const nutrition = tools.find(({ name }) => name === 'nutrition_add_meals');
  const workouts = tools.find(({ name }) => name === 'workouts_add_sessions');
  assert.equal(nutrition.inputSchema.properties.entries.items.properties.amount.maximum, 20000);
  assert.equal(workouts.inputSchema.properties.entries.items.properties.amount.maximum, 1440);

  const rejected = await app.rpc('tools/call', toolArgs('workouts_add_sessions', batch([food], batchId)));
  assert.equal(rejected.isError, true);
  const meal = batch([{ name: food.name, amount: food.amount }], batchId);
  const exercise = batch([{ name: workout.name, amount: workout.amount }], batchId);
  const [savedMeal, savedExercise] = await Promise.all([
    app.rpc('tools/call', toolArgs('nutrition_add_meals', meal)),
    app.rpc('tools/call', toolArgs('workouts_add_sessions', exercise)),
  ]);
  assert.equal(JSON.parse(savedMeal.content[0].text).added, 1);
  assert.equal(JSON.parse(savedExercise.content[0].text).added, 1);

  const nutritionEntries = (await app.api('/api/nutrition?day=' + day)).data;
  const workoutEntries = (await app.api('/api/workouts?day=' + day)).data;
  assert.deepEqual(nutritionEntries.map(({ kind }) => kind), ['food']);
  assert.deepEqual(workoutEntries.map(({ kind }) => kind), ['workout']);

  const overview = await app.api('/api/entries/view?from=' + day + '&to=' + day);
  assert.deepEqual(overview.data.totals[day], {
    food: { count: 1, amount: food.amount },
    workout: { count: 1, amount: workout.amount },
  });
});

test('mixed requests enforce both feature rules before saving any entry', async (t) => {
  const app = openWorker(t);
  const invalidSession = { ...workout, amount: 0 };
  const invalidMeal = { ...food, amount: 20001 };

  for (const [path, invalid, valid, message] of [
    ['/api/workouts/batch', invalidSession, food, /длительность/],
    ['/api/nutrition/batch', invalidMeal, workout, /калории/],
  ]) {
    const scoped = await app.api(path, add(batch([invalid])));
    const combined = await app.api('/api/entries/batch', add(batch([valid, invalid])));
    assert.equal(scoped.status, 400);
    assert.deepEqual(combined, scoped);
    assert.match(combined.data.error, message);
  }
  assert.deepEqual((await app.api('/api/entries?day=' + day)).data, []);
  const method = await app.fetch('/api/nutrition/batch');
  assert.equal(method.status, 405);
  assert.equal(method.headers.get('Allow'), 'POST');
  assert.equal((await app.fetch('/api/nutrition/')).status, 404);
});

test('new entries use feature tables and mixed input keeps its original order', async (t) => {
  const app = openWorker(t);
  const input = batch([workout, food, { ...workout, name: 'Бег' }]);
  const saved = await app.api('/api/entries/batch', add(input));
  assert.equal(saved.status, 200);
  assert.equal(app.sqlite.prepare("SELECT name FROM sqlite_schema WHERE name = 'journal_entries'").get(), undefined);
  assert.equal(app.sqlite.prepare('SELECT calories FROM nutrition_entries').get().calories, food.amount);
  assert.deepEqual(app.sqlite.prepare('SELECT duration_minutes FROM workout_sessions').all().map((row) => row.duration_minutes),
    [workout.amount, workout.amount]);
  assert.deepEqual((await app.api('/api/entries?day=' + day)).data, saved.data.entries);
  assert.equal((await app.api('/api/entries/batch', add(input))).data.replayed, true);
});

test('migration and later moves between features preserve identity and order', async (t) => {
  const legacyId = crypto.randomUUID();
  const app = openWorker(t, (sqlite) => {
    sqlite.prepare(
      'INSERT INTO journal_entries (owner_id, id, kind, day, name, amount, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run('test-owner', legacyId, food.kind, day, food.name, food.amount, 1700000000);
  });
  const created = await app.api('/api/entries/batch', add(batch([workout])));
  const newId = created.data.entries[0].id;
  const legacyPath = '/api/nutrition/' + legacyId;
  assert.equal((await app.api(legacyPath)).data.id, legacyId);
  assert.equal((await app.api('/api/workouts/' + legacyId, { method: 'PUT', body: { ...workout, day } })).status, 404);

  const update = await app.api(legacyPath, { method: 'PUT', body: { ...food, day, amount: 400 } });
  assert.equal(update.status, 200);
  assert.equal(app.sqlite.prepare("SELECT name FROM sqlite_schema WHERE name = 'journal_entries'").get(), undefined);
  assert.equal(app.sqlite.prepare('SELECT calories FROM nutrition_entries WHERE id = ?').get(legacyId).calories, 400);

  const atOverview = '/api/entries/' + legacyId;
  const moved = await app.api(atOverview, { method: 'PUT', body: { ...workout, day } });
  assert.deepEqual(moved.data, { id: legacyId, ...workout, day });
  assert.equal((await app.api(legacyPath)).status, 404);
  assert.equal(app.sqlite.prepare('SELECT created_at FROM workout_sessions WHERE id = ?').get(legacyId).created_at, 1700000000);
  assert.deepEqual((await app.api('/api/entries?day=' + day)).data.map(({ id }) => id), [legacyId, newId]);
  assert.equal((await app.api(atOverview, { method: 'DELETE' })).status, 200);
  assert.equal((await app.api(atOverview)).status, 404);
  assert.equal(app.sqlite.prepare('SELECT count(*) AS count FROM workout_sessions').get().count, 1);
});

test('a failed move between features rolls back the new row and leaves the original intact', async (t) => {
  const id = crypto.randomUUID();
  const app = openWorker(t, (sqlite) => {
    sqlite.prepare('INSERT INTO journal_entries (owner_id, id, kind, day, name, amount) VALUES (?, ?, ?, ?, ?, ?)')
      .run('test-owner', id, food.kind, day, food.name, food.amount);
  });
  app.sqlite.exec(
    "CREATE TRIGGER reject_meal_delete BEFORE DELETE ON nutrition_entries " +
      "BEGIN SELECT RAISE(ABORT, 'test rejection'); END"
  );

  const path = '/api/entries/' + id;
  assert.equal((await app.api(path, { method: 'PUT', body: { ...workout, day } })).status, 503);
  assert.equal((await app.api(path)).data.amount, food.amount);
  assert.equal(app.sqlite.prepare('SELECT count(*) AS count FROM workout_sessions').get().count, 0);
});

test('operation receipts created by the previous worker still prevent resurrection', async (t) => {
  const id = crypto.randomUUID();
  const entry = { id, kind: food.kind, day, name: food.name, amount: food.amount };
  const fingerprint = createHash('sha256').update(JSON.stringify([entry])).digest('hex');
  const app = openWorker(t, (sqlite) => {
    sqlite.prepare(
      'INSERT INTO journal_operations (owner_id, operation_id, fingerprint, attempt, added) VALUES (?, ?, ?, ?, ?)'
    ).run('test-owner', 'entry:' + id, fingerprint, crypto.randomUUID(), 1);
  });

  const path = '/api/nutrition/' + id;
  assert.equal((await app.api(path, add(entry))).status, 200);
  assert.equal((await app.api(path)).status, 404);
  assert.equal((await app.api(path, add({ ...entry, amount: 500 }))).status, 409);
  assert.equal(app.sqlite.prepare('SELECT count(*) AS count FROM nutrition_entries').get().count, 0);
});

test('incompatible legacy data aborts the entire schema migration', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  for (const migration of migrations.slice(0, -1)) applySqliteMigration(db, migration);
  const insert = db.prepare(
    'INSERT INTO journal_entries (owner_id, id, kind, day, name, amount) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insert.run('test-owner', crypto.randomUUID(), food.kind, day, food.name, food.amount);
  insert.run('test-owner', crypto.randomUUID(), workout.kind, day, workout.name, 0);

  assert.throws(() => applySqliteMigration(db, migrations.at(-1)), /CHECK constraint/);
  assert.equal(db.prepare('SELECT count(*) AS count FROM journal_entries').get().count, 2);
  assert.equal(db.prepare('SELECT count(*) AS count FROM nutrition_entries').get().count, 0);
});
