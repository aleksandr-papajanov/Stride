import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import worker from '../dist/server/index.js';
import { nutritionApi } from '../features/nutrition/api.mjs';
import { workoutsApi } from '../features/workouts/api.mjs';
import { apiRouter } from '../platform/api.mjs';
import { afterFeatureCutover, applySqliteMigration, beforeFeatureCutover, legacyEntries, legacyOperations } from './migrations.mjs';

const day = '2026-12-05';
const food = { kind: 'food', name: 'Овсянка', amount: 350 };
const workout = { kind: 'workout', name: 'Ходьба', amount: 20 };

function openWorker(t, seed = () => {}, fetchWorker = worker.fetch) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  for (const migration of beforeFeatureCutover) applySqliteMigration(sqlite, migration);
  seed(sqlite);
  for (const migration of afterFeatureCutover) applySqliteMigration(sqlite, migration);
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
    return fetchWorker(new Request('https://stride.test' + path, {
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
  assert.deepEqual(tools.map(({ name }) => name).filter((name) => [
    'add_overview_entries',
    'list_overview_day',
    'nutrition_add_meals',
    'nutrition_list_meals',
    'workouts_add_sessions',
    'workouts_list_sessions',
  ].includes(name)).sort(), [
    'add_overview_entries', 'list_overview_day', 'nutrition_add_meals', 'nutrition_list_meals',
    'workouts_add_sessions', 'workouts_list_sessions',
  ]);
  const items = tools.find(({ name }) => name === 'add_overview_entries').inputSchema.properties.entries.items;
  assert.equal(items.oneOf.find(({ properties }) => properties.kind?.enum[0] === 'workout').properties.amount.maximum, 1440);

  const invalid = batch([{ ...workout, amount: 1441 }]);
  assert.equal((await app.api('/api/entries/batch', add(invalid))).status, 400);
  assert.equal((await app.rpc('tools/call', toolArgs('add_overview_entries', invalid))).isError, true);
  assert.equal((await app.api('/api/nutrition/batch', add(batch([workout])))).status, 400);

  const good = batch([food, workout]);
  const result = await app.rpc('tools/call', toolArgs('add_overview_entries', good));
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
  const denied = await app.rpc('tools/call', toolArgs('add_overview_entries', good), null);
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
    app.rpc('tools/call', toolArgs('add_overview_entries', input)),
  ]);
  assert.equal(http.status, 200);
  const { replayed, entries } = http.data;
  assert.equal(JSON.parse(mcp.content[0].text).added, replayed ? 2 : 0);
  assert.equal((await app.api('/api/entries/batch', add(input))).data.replayed, true);
  assert.equal((await app.api('/api/entries/batch', add({ ...input, entries: [workout, food] }))).status, 409);
  const changed = await app.rpc('tools/call', toolArgs('add_overview_entries', { ...input, entries: [food, workout, food] }));
  assert.equal(changed.isError, true);
  assert.equal((await app.api('/api/entries?day=' + day)).data.length, 2);

  const removed = await app.api('/api/entries/' + entries[0].id, { method: 'DELETE' });
  assert.equal(removed.status, 200);
  assert.equal((await app.api('/api/entries/batch', add(input))).data.replayed, true);
  assert.equal((await app.api('/api/entries/' + entries[0].id)).status, 404);
  assert.equal((await app.api('/api/entries/batch', { ...add(input), owner: 'other' })).data.replayed, false);
});

test('a failed SQL insert rolls back both feature entries and the operation key', async (t) => {
  const app = openWorker(t);
  app.sqlite.exec(
    "CREATE TRIGGER reject_workout BEFORE INSERT ON workout_sessions " +
      "BEGIN SELECT RAISE(ABORT, 'test rejection'); END"
  );
  const input = batch([food, workout]);
  assert.equal((await app.api('/api/entries/batch', add(input))).status, 503);
  assert.deepEqual((await app.api('/api/entries?day=' + day)).data, []);
  assert.equal(app.sqlite.prepare('SELECT count(*) AS count FROM creation_operations').get().count, 0);
  app.sqlite.exec('DROP TRIGGER reject_workout');
  assert.equal((await app.api('/api/entries/batch', add(input))).data.added, 2);
});

test('migration preserves existing rows, legacy routes and legacy MCP operation IDs', async (t) => {
  const singleId = crypto.randomUUID();
  const batchId = '791ce646-204d-4973-9359-c3064e20a137';
  // This is the deterministic entry ID emitted by the previous worker for this batch's first item.
  const legacyBatchEntry = '3aac5968-180a-1e97-8cf3-64df9c66de57';
  const app = openWorker(t, (sqlite) => {
    const insert = sqlite.prepare('INSERT INTO ' + legacyEntries + ' (owner_id, id, kind, day, name, amount) VALUES (?, ?, ?, ?, ?, ?)');
    insert.run('test-owner', singleId, food.kind, day, food.name, food.amount);
    insert.run('test-owner', legacyBatchEntry, workout.kind, day, workout.name, workout.amount);
  });
  const path = '/api/nutrition/' + singleId;
  assert.equal((await app.api(path, add({ ...food, day }))).data.id, singleId);
  assert.equal((await app.api(path, add({ ...food, day, amount: 400 }))).status, 409);
  const changedBatch = await app.rpc('tools/call', toolArgs('add_overview_entries', batch([workout, food], batchId)));
  assert.equal(changedBatch.isError, true);
  const oldBatch = await app.rpc('tools/call', toolArgs('add_overview_entries', batch([workout], batchId)));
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
  assert.equal(nutrition.inputSchema.properties.entries.items.oneOf[0].properties.nutrition.properties.calories.maximum, 20000);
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
  assert.deepEqual(app.sqlite.prepare('SELECT name FROM sqlite_schema WHERE name IN (?, ?)').all(
    legacyEntries, legacyOperations
  ), []);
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
      'INSERT INTO ' + legacyEntries + ' (owner_id, id, kind, day, name, amount, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run('test-owner', legacyId, food.kind, day, food.name, food.amount, 1700000000);
  });
  const created = await app.api('/api/entries/batch', add(batch([workout])));
  const newId = created.data.entries[0].id;
  const legacyPath = '/api/nutrition/' + legacyId;
  assert.equal((await app.api(legacyPath)).data.id, legacyId);
  assert.equal((await app.api('/api/workouts/' + legacyId, { method: 'PUT', body: { ...workout, day } })).status, 404);

  const update = await app.api(legacyPath, { method: 'PUT', body: { ...food, day, amount: 400 } });
  assert.equal(update.status, 200);
  assert.deepEqual(app.sqlite.prepare('SELECT name FROM sqlite_schema WHERE name IN (?, ?)').all(
    legacyEntries, legacyOperations
  ), []);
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
    sqlite.prepare('INSERT INTO ' + legacyEntries + ' (owner_id, id, kind, day, name, amount) VALUES (?, ?, ?, ?, ?, ?)')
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
      'INSERT INTO ' + legacyOperations + ' (owner_id, operation_id, fingerprint, attempt, added) VALUES (?, ?, ?, ?, ?)'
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
  for (const migration of beforeFeatureCutover) applySqliteMigration(db, migration);
  const insert = db.prepare(
    'INSERT INTO ' + legacyEntries + ' (owner_id, id, kind, day, name, amount) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insert.run('test-owner', crypto.randomUUID(), food.kind, day, food.name, food.amount);
  insert.run('test-owner', crypto.randomUUID(), workout.kind, day, workout.name, 0);

  assert.throws(() => applySqliteMigration(db, afterFeatureCutover[0]), /CHECK constraint/);
  assert.equal(db.prepare(('SELECT count(*) AS count FROM ' + legacyEntries)).get().count, 2);
  assert.equal(db.prepare('SELECT count(*) AS count FROM nutrition_entries').get().count, 0);
});

test('nutrition and workouts work with the overview route disabled', async (t) => {
  const scopedApi = apiRouter([nutritionApi, workoutsApi]);
  const app = openWorker(t, undefined, (request, env) =>
    scopedApi(request, new URL(request.url), env.DB, request.headers.get('oai-authenticated-user-id')));
  assert.equal((await app.api('/api/entries?day=' + day)).status, 404);
  assert.equal((await app.api('/api/nutrition/batch', add(batch([food])))).status, 200);
  assert.equal((await app.api('/api/workouts/batch', add(batch([workout])))).status, 200);
  assert.deepEqual((await app.api('/api/nutrition?day=' + day)).data.map(({ kind }) => kind), ['food']);
  assert.deepEqual((await app.api('/api/workouts?day=' + day)).data.map(({ kind }) => kind), ['workout']);
});

test('portion nutrition uses catalog data, overrides client nutrition and survives catalog changes', async (t) => {
  const app = openWorker(t);
  const per100 = { calories: 46, protein_g: 3.5, fat_g: 1.5, carbs_g: 4.7 };
  const milk = { name: 'Молоко 1,5 %', per100, verified: true, reference: 'Этикетка' };
  const product = await app.api('/api/nutrition/products', add(milk));
  assert.equal(product.status, 201);
  assert.equal(product.data.verified, true);
  assert.deepEqual((await app.api('/api/nutrition/products', { owner: 'other' })).data, []);
  const source = { type: 'product', id: product.data.id };
  const input = batch([{ grams: 250, source, nutrition: { calories: 1 } }]);
  assert.equal((await app.api('/api/nutrition/batch', { ...add(input), owner: 'other' })).status, 404);

  const first = await app.api('/api/nutrition/batch', add(input));
  assert.equal(first.status, 200);
  const entry = first.data.entries[0];
  const expected = { calories: 115, protein_g: 8.75, fat_g: 3.75, carbs_g: 11.75 };
  assert.deepEqual(entry.details, { grams: 250, nutrition: expected, source });
  const url = '/api/nutrition/products/' + product.data.id;
  assert.equal((await app.api(url, { method: 'PUT', body: { ...milk, per100: { ...per100, calories: 50 } } })).status, 200);
  assert.equal((await app.api(url, { method: 'DELETE' })).status, 200);

  const replay = await app.api('/api/nutrition/batch', add(input));
  assert.equal(replay.data.replayed, true);
  assert.deepEqual(replay.data.entries[0].details.nutrition, expected);
  assert.equal((await app.api('/api/nutrition/batch', add({ ...input, entries: [{ grams: 200, source }] }))).status, 409);

  const mixedView = await app.api('/api/entries/view?from=' + day + '&to=' + day);
  assert.deepEqual(mixedView.data.totals[day].food.nutrition, { ...expected, missing_macros: 0 });
  assert.equal((await app.api('/api/nutrition/' + entry.id, { method: 'DELETE' })).status, 200);
  assert.equal((await app.api('/api/nutrition/batch', add(input))).data.replayed, true);
  assert.deepEqual((await app.api('/api/nutrition?day=' + day)).data, []);
});

test('recipes combine catalog and custom ingredients; MCP supports catalog and meal management', async (t) => {
  const app = openWorker(t);
  async function tool(name, args) {
    const result = await app.rpc('tools/call', toolArgs(name, args));
    assert.equal(result.isError, false, JSON.stringify(result.content));
    return JSON.parse(result.content[0].text);
  }
  const { tools } = await app.rpc('tools/list');
  for (const resource of ['product', 'recipe', 'meal']) {
    for (const method of ['get', 'update', 'delete']) {
      assert.ok(tools.some(({ name }) => name === 'nutrition_' + method + '_' + resource));
    }
  }

  const cheeseNutrition = { calories: 100, protein_g: 12, fat_g: 4, carbs_g: 4 };
  const applesNutrition = { calories: 50, protein_g: 0, fat_g: 0, carbs_g: 12.5 };
  const cheese = await tool('nutrition_add_product', { name: 'Творог', per100: cheeseNutrition });
  const updatedCheese = await tool('nutrition_update_product', {
    id: cheese.id, data: { name: 'Творог', per100: cheeseNutrition, verified: true, reference: 'Этикетка' },
  });
  assert.equal(updatedCheese.verified, true);
  assert.equal((await tool('nutrition_get_product', { id: cheese.id })).reference, 'Этикетка');
  assert.equal((await tool('nutrition_list_products', {}))[0].id, cheese.id);
  const ingredients = [
    { product_id: cheese.id, grams: 150 },
    { name: 'Яблочное пюре', per100: applesNutrition, grams: 50 },
  ];
  const recipe = await tool('nutrition_add_recipe', {
    name: 'Творожный десерт', instructions: 'Перемешать.', yield_grams: 175, ingredients,
  });
  assert.deepEqual(recipe.nutrition, { calories: 175, protein_g: 18, fat_g: 6, carbs_g: 12.25 });
  assert.equal((await tool('nutrition_get_recipe', { id: recipe.id })).instructions, 'Перемешать.');
  assert.equal((await tool('nutrition_list_recipes', {}))[0].id, recipe.id);
  await tool('nutrition_delete_product', { id: cheese.id });
  const edited = await tool('nutrition_update_recipe', {
    id: recipe.id, data: { name: recipe.name, instructions: 'Охладить.', yield_grams: 175, ingredients },
  });
  assert.equal(edited.instructions, 'Охладить.');
  assert.deepEqual(edited.nutrition, recipe.nutrition);

  const added = await tool('nutrition_add_meals', batch([{ grams: 87.5, source: { type: 'recipe', id: recipe.id } }]));
  assert.equal(added.added, 1);
  const { entries } = await tool('nutrition_list_meals', { day });
  assert.deepEqual(entries[0].details.nutrition, { calories: 87.5, protein_g: 9, fat_g: 3, carbs_g: 6.13 });
  await tool('nutrition_delete_recipe', { id: recipe.id });
  assert.equal((await tool('nutrition_get_meal', { id: entries[0].id })).details.nutrition.calories, 87.5);
  await tool('nutrition_update_meal', {
    id: entries[0].id, data: { day, name: 'Десерт', grams: 80, nutrition: entries[0].details.nutrition },
  });
  assert.equal((await tool('nutrition_get_meal', { id: entries[0].id })).name, 'Десерт');
  await tool('nutrition_delete_meal', { id: entries[0].id });
  assert.deepEqual((await tool('nutrition_list_meals', { day })).entries, []);
});

test('custom portions contribute precise nutrition and old entries remain partial', async (t) => {
  const app = openWorker(t);
  await app.api('/api/nutrition', add({ day, name: 'Старая запись', amount: 100 }));
  const partial = { calories: 123.45, protein_g: 10, fat_g: 3, carbs_g: 15 };
  const item = { kind: 'food', name: 'Салат', grams: 125, nutrition: partial };
  const added = await app.api('/api/entries/batch', add(batch([item, workout])));
  assert.equal(added.status, 200);
  assert.equal(added.data.entries[0].details.grams, 125);
  const invalid = await app.api('/api/nutrition/batch', add(batch([{ ...item, nutrition: { calories: 123 } }])));
  assert.equal(invalid.status, 400);
  const { data } = await app.api('/api/nutrition/view?from=' + day + '&to=' + day);
  assert.deepEqual(data.totals[day].food.nutrition, { ...partial, calories: 223.45, missing_macros: 1 });
});
