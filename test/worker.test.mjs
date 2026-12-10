import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import worker from '../dist/server/index.js';
import { createDbContext } from '../app/db-context.mjs';
import { nutritionApi } from '../features/nutrition/api.mjs';
import { workoutsApi } from '../features/workouts/api.mjs';
import { createApi } from '../platform/api.mjs';
import { migrations } from '../scripts/migrations.mjs';

const day = '2026-12-05';
const food = { kind: 'food', name: 'Oatmeal', grams: 250, nutrition: { calories: 350, protein_g: 10, fat_g: 8, carbs_g: 56 } };

function openWorker(t, fetchWorker = worker.fetch, schema = migrations) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  for (const { sql } of schema) sqlite.exec(sql);
  const DB = {
    prepare(sql) {
      return {
        bind(...values) {
          const statement = sqlite.prepare(sql);
          return {
            first: () => statement.get(...values),
            all: () => ({ results: statement.all(...values) }),
            raw: () => {
              const rows = sqlite.prepare(sql);
              rows.setReturnArrays(true);
              return rows.all(...values);
            },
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
  async function rawRpc(method, params, owner) {
    const { data } = await api('/mcp', { method: 'POST', owner, body: { jsonrpc: '2.0', id: 1, method, params } });
    return data.result;
  }

  const taskByOwner = new Map();
  async function rpc(method, params, owner) {
    if (method !== 'tools/call') return rawRpc(method, params, owner);
    if (!taskByOwner.has(owner)) {
      taskByOwner.set(owner, rawRpc(method, toolArgs('journal_start_task', { title: 'Run integration test' }), owner));
    }
    const task = await taskByOwner.get(owner);
    if (task.isError) return task;
    const { task_id } = JSON.parse(task.content[0].text);
    return rawRpc(method, toolArgs(params.name, { ...params.arguments, task_id }), owner);
  }
  return { api, fetch, rpc, rawRpc, sqlite };
}

function batch(entries, batchId = crypto.randomUUID(), date = day) {
  return { day: date, batch_id: batchId, entries };
}

function toolArgs(name, args) {
  return { name, arguments: args };
}

const add = (body) => ({ method: 'POST', body });

test('MCP requires an owner-scoped journal task and keeps one report for its calls', async (t) => {
  const app = openWorker(t);
  const path = '/api/overview/journal';
  const call = (name, args, owner) => app.rawRpc('tools/call', toolArgs(name, args), owner);
  const success = async (name, args) => {
    const result = await call(name, args);
    assert.equal(result.isError, false, result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  const { tools } = await app.rawRpc('tools/list');
  assert.ok(tools.find(({ name }) => name === 'nutrition_add_meals').inputSchema.required.includes('task_id'));
  const discover = await app.rawRpc('server/discover');
  assert.match(discover.instructions, /journal_finish_task/);
  const input = batch([food]);
  assert.equal((await call('nutrition_add_meals', input)).isError, true);
  assert.deepEqual((await app.api('/api/nutrition?day=' + day)).data, []);
  const { task_id } = await success('journal_start_task', { title: 'Log breakfast' });
  assert.deepEqual((await app.api(path)).data.entries, []);
  assert.equal((await call('nutrition_add_meals', { ...input, task_id }, 'other')).isError, true);
  await success('nutrition_list_products', { task_id });
  const saved = await success('nutrition_add_meals', { ...input, task_id });
  assert.equal(saved.added, 1);
  const pending = (await app.api(path)).data.entries;
  assert.equal(pending.length, 1);
  assert.equal(pending[0].finished_at, null);
  assert.equal(pending[0].title, 'Log breakfast');
  const summary = 'Logged oatmeal for breakfast after checking the product catalog.';
  await success('journal_finish_task', { task_id, summary });
  await success('journal_finish_task', { task_id, summary });
  assert.equal((await call('nutrition_list_meals', { day, task_id })).isError, true);
  const entries = (await app.api(path)).data.entries;
  assert.equal(entries.length, 1);
  assert.equal(entries[0].summary, summary);
  assert.ok(entries[0].finished_at);
  assert.deepEqual((await app.api(path, { owner: 'other' })).data.entries, []);
  assert.equal((await app.api(path, { owner: null })).status, 401);
  assert.equal((await app.api(path, { method: 'POST' })).status, 405);
});

test('journal search combines keywords, status, Stockholm date boundaries and stable sorting for the current owner', async (t) => {
  const app = openWorker(t);
  const call = (name, args, owner) => app.rawRpc('tools/call', toolArgs(name, args), owner);
  async function addTask(title, started, summary, owner = 'test-owner') {
    const result = await call('journal_start_task', { title }, owner);
    const { task_id } = JSON.parse(result.content[0].text);
    await call('nutrition_list_products', { task_id }, owner);
    app.sqlite.prepare('UPDATE agent_tasks SET started_at = unixepoch(?) WHERE id = ?').run(started, task_id);
    if (summary) await call('journal_finish_task', { task_id, summary }, owner);
    return task_id;
  }
  const first = await addTask('Вакансии в Malmö', '2026-03-28T23:00:00Z', 'Нашёл вакансию разработчика.');
  const pending = await addTask('ВАКАНСИИ: технические позиции', '2026-03-29T20:00:00Z');
  await addTask('Вакансии до начала дня', '2026-03-28T22:59:59Z', 'Сохранено.');
  await addTask('Вакансии после конца дня', '2026-03-29T22:00:00Z', 'Сохранено.');
  await addTask('Вакансии другого владельца', '2026-03-29T10:00:00Z', 'Сохранено.', 'other');
  const filters = { q: 'ваКАнс', from: '2026-03-29', to: '2026-03-29', sort: 'oldest' };
  const result = await call('journal_list_tasks', filters);
  assert.equal(result.isError, false, result.content[0].text);
  const found = JSON.parse(result.content[0].text);
  assert.deepEqual(found.entries.map(({ id }) => id), [first, pending]);
  const path = '/api/overview/journal?';
  assert.deepEqual((await app.api(path + new URLSearchParams(filters))).data, found);
  const completed = await call('journal_list_tasks', { ...filters, q: 'MALMO разработ', status: 'completed' });
  assert.deepEqual(JSON.parse(completed.content[0].text).entries.map(({ id }) => id), [first]);
  const unfinished = await call('journal_list_tasks', { ...filters, status: 'in_progress' });
  assert.deepEqual(JSON.parse(unfinished.content[0].text).entries.map(({ id }) => id), [pending]);
  const newest = await call('journal_list_tasks', { ...filters, sort: 'recent' });
  assert.deepEqual(JSON.parse(newest.content[0].text).entries.map(({ id }) => id), [pending, first]);
  assert.equal((await app.api(path + 'from=2026-03-30&to=2026-03-29')).status, 400);
  assert.equal((await app.api(path + 'sort=invalid')).status, 400);
  assert.equal((await app.api(path, { owner: '' })).status, 401);
  assert.equal(app.sqlite.prepare('SELECT count(*) AS total FROM agent_tasks').get().total, 5);
  const { tools } = await app.rawRpc('tools/list');
  assert.deepEqual(tools.find(({ name }) => name === 'journal_list_tasks').inputSchema.required, []);
});

test('MCP catalog units convert to grams and saved portions keep their original conversion', async (t) => {
  const app = openWorker(t);
  const tool = async (name, args) => {
    const result = await app.rpc('tools/call', toolArgs(name, args));
    assert.equal(result.isError, false, result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  const product = {
    name: 'Egg', unit: { label: 'piece', grams: 55 },
    per100: { calories: 140, protein_g: 13, fat_g: 10, carbs_g: 1 },
  };
  const egg = await tool('nutrition_add_product', product);
  const recipe = await tool('nutrition_add_recipe', {
    name: 'Omelet', yield_grams: 100, yield_units: 3, unit_label: 'serving',
    ingredients: [{ product_id: egg.id, units: 2 }],
  });
  assert.equal(recipe.ingredients[0].grams, 110);
  const command = batch([
    { source: { type: 'product', id: egg.id }, units: 2 },
    { source: { type: 'recipe', id: recipe.id }, units: 3 },
  ]);
  assert.equal((await tool('nutrition_add_meals', command)).added, 2);
  await tool('nutrition_update_product', { id: egg.id, data: { ...product, unit: { label: 'piece', grams: 60 } } });
  assert.equal((await tool('nutrition_add_meals', command)).added, 0);
  const { entries } = await tool('nutrition_list_meals', { day });
  const saved = entries.find(({ name }) => name === 'Egg').details;
  assert.equal(saved.grams, 110);
  assert.equal(saved.units, 2);
  assert.deepEqual(saved.unit, product.unit);
  assert.equal(entries.find(({ name }) => name === 'Omelet').details.grams, 100);
});

test('catalog pickers search both catalogs with bounded results and keep names in sync', async (t) => {
  const app = openWorker(t);
  const products = '/api/nutrition/products';
  const recipes = '/api/nutrition/recipes';
  const per100 = { calories: 60, protein_g: 3, fat_g: 2, carbs_g: 7 };
  const product = (name) => ({ name, per100, unit: { label: 'cup', grams: 100 } });
  const { data: saved } = await app.api(products, add(product('Йогурт с ягодами')));
  const { data: recipe } = await app.api(recipes, add({ name: 'Йогурт и овёс', ingredients: [{ product_id: saved.id, grams: 100 }] }));
  await app.api(products, { ...add(product('Йогурт другой владелец')), owner: 'other' });
  const search = (path, q) => app.api(path + '/search?' + new URLSearchParams({ q }));
  assert.deepEqual((await search(products, 'ЙОГУР яг')).data.map(({ id }) => id), [saved.id]);
  assert.deepEqual((await search(recipes, 'овё')).data.map(({ id }) => id), [recipe.id]);
  assert.deepEqual((await search(products, 'несуществующий')).data, []);
  assert.equal((await search(products, 'x'.repeat(121))).status, 400);
  await app.api(products + '/' + saved.id, { method: 'PUT', body: product('Творог с ягодами') });
  assert.deepEqual((await search(products, 'йог')).data, []);
  assert.equal((await search(products, 'тво')).data[0].unit.label, 'cup');
  await app.api(products + '/' + saved.id, { method: 'DELETE' });
  assert.deepEqual((await search(products, 'тво')).data, []);
  for (let index = 0; index < 14; index++) await app.api(products, add(product('Ягодный напиток ' + index)));
  assert.equal((await search(products, 'ягод')).data.length, 12);
});

test('nutrition goals are shared between MCP and HTTP and scoped to the owner', async (t) => {
  const app = openWorker(t);
  const path = '/api/nutrition/goals';
  const write = (body) => app.rpc('tools/call', toolArgs('nutrition_update_goals', body));
  assert.deepEqual((await app.api(path)).data, {});
  assert.equal((await write({ calories: 2100, protein_g: 110 })).isError ?? false, false);
  assert.deepEqual((await app.api(path)).data, { calories: 2100, protein_g: 110 });
  assert.deepEqual((await app.api(path, { owner: 'another-owner' })).data, {});
  assert.equal((await write({ calories: -1 })).isError, true);
  await write({ protein_g: null, fat_g: 65 });
  const result = await app.rpc('tools/call', toolArgs('nutrition_get_goals', {}));
  assert.equal(result.isError, false);
  assert.deepEqual(JSON.parse(result.content[0].text), { calories: 2100, fat_g: 65 });
});

test('serves existing pages with their own entry contract', async (t) => {
  const app = openWorker(t);
  for (const [page, max] of [['/nutrition/edit', 20000], ['/workouts/edit', 1440]]) {
    const html = await (await app.fetch(page)).text();
    assert.match(html, new RegExp('max="' + max + '"'));
    assert.doesNotMatch(html, /{{\w+}}/);
  }
  assert.equal((await app.fetch('/')).status, 200);
  for (const [path, heading] of [
    ['/nutrition/', 'Nutrition'], ['/nutrition/products', 'Products'],
    ['/nutrition/recipes', 'Recipes'],
  ]) {
    const response = await app.fetch(path);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, new RegExp('<h1>' + heading + '</h1>'));
    assert.doesNotMatch(html, /{{\w+}}/);
  }
  assert.equal((await app.fetch('/app.js')).status, 200);
});

test('overview reads nutrition and completed workouts while food writes use the meal API', async (t) => {
  const app = openWorker(t);
  const input = batch([food]);
  const result = await app.rpc('tools/call', toolArgs('add_overview_entries', input));
  assert.deepEqual(JSON.parse(result.content[0].text), { day, added: 1, already_saved: 0 });
  assert.equal((await app.api('/api/nutrition/batch', add(input))).data.replayed, true);
  assert.equal((await app.api('/api/entries/batch', add(batch([{ kind: 'workout', name: 'Walk', amount: 20 }])))).status, 400);
  const workoutPath = '/api/workouts/' + day;
  assert.equal((await app.api(workoutPath + '/result', { method: 'PUT', body: {
    status: 'completed', duration_minutes: 20, exercises: [],
  } })).status, 200);
  const viewPath = '/api/entries/view?from=2026-11-29&to=' + day;
  const { data: view } = await app.api(viewPath);
  assert.deepEqual(view.totals[day], {
    food: { count: 1, amount: 350, nutrition: food.nutrition }, workout: { count: 1, amount: 20 },
  });
  assert.deepEqual((await app.api(viewPath, { owner: 'other' })).data, { entries: [], totals: {} });
  assert.equal((await app.api(viewPath, { owner: null })).status, 401);
  assert.equal((await app.api('/api/entries/batch', { ...add(input), mutation: false })).status, 403);
  const denied = await app.rpc('tools/call', toolArgs('add_overview_entries', input), null);
  assert.equal(denied.isError, true);
});

test('racing writes, cross-client replay and edited replays leave a single complete batch', async (t) => {
  const app = openWorker(t);
  const input = batch([food, { ...food, name: 'Soup' }]);
  const [http, mcp] = await Promise.all([
    app.api('/api/entries/batch', add(input)),
    app.rpc('tools/call', toolArgs('add_overview_entries', input)),
  ]);
  assert.equal(http.status, 200);
  const { replayed, entries } = http.data;
  assert.equal(JSON.parse(mcp.content[0].text).added, replayed ? 2 : 0);
  assert.equal((await app.api('/api/entries/batch', add(input))).data.replayed, true);
  assert.equal((await app.api('/api/entries/batch', add({ ...input, entries: [...input.entries].reverse() }))).status, 409);
  const changed = await app.rpc('tools/call', toolArgs('add_overview_entries', { ...input, entries: [...input.entries, food] }));
  assert.equal(changed.isError, true);
  assert.equal((await app.api('/api/entries?day=' + day)).data.length, 2);

  const removed = await app.api('/api/entries/' + entries[0].id, { method: 'DELETE' });
  assert.equal(removed.status, 200);
  assert.equal((await app.api('/api/entries/batch', add(input))).data.replayed, true);
  assert.equal((await app.api('/api/entries/' + entries[0].id)).status, 404);
  assert.equal((await app.api('/api/entries/batch', { ...add(input), owner: 'other' })).data.replayed, false);
});

test('a failed SQL insert rolls back the full meal batch and its operation key', async (t) => {
  const app = openWorker(t);
  app.sqlite.exec(
    "CREATE TRIGGER reject_meal BEFORE INSERT ON stride_nutrition_entries WHEN NEW.name = 'Soup' " +
      "BEGIN SELECT RAISE(ABORT, 'test rejection'); END"
  );
  const input = batch([food, { ...food, name: 'Soup' }]);
  assert.equal((await app.api('/api/entries/batch', add(input))).status, 503);
  assert.deepEqual((await app.api('/api/entries?day=' + day)).data, []);
  assert.equal(app.sqlite.prepare('SELECT count(*) AS count FROM stride_creation_operations').get().count, 0);
  app.sqlite.exec('DROP TRIGGER reject_meal');
  assert.equal((await app.api('/api/entries/batch', add(input))).data.added, 2);
});

test('workout plans and results share one day, preserve variable sets, and isolate owners', async (t) => {
  const app = openWorker(t);
  const tool = async (name, args) => {
    const result = await app.rpc('tools/call', toolArgs(name, args));
    assert.equal(result.isError, false, result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  const path = '/api/workouts/' + day;
  const { id } = await tool('workouts_add_exercise', { name: 'Leg press' });
  assert.deepEqual((await tool('workouts_list_exercises', {})).entries, [{ id, name: 'Leg press', format: 'strength' }]);
  assert.deepEqual(await tool('workouts_get_exercise', { id }), { id, name: 'Leg press', format: 'strength' });
  assert.deepEqual((await app.api('/api/workouts/exercises', { owner: 'other' })).data, []);
  assert.equal((await app.api('/api/workouts/exercises/' + id, { method: 'PUT', owner: 'other', body: { name: 'No' } })).status, 404);

  const plan = {
    start_time: '18:30', duration_minutes: 45, exercises: [
      { exercise_id: id, sets: [{ reps: 12, weight_kg: 50 }, { reps: 8, weight_kg: 60 }] },
    ],
  };
  const result = {
    status: 'partial', duration_minutes: 32, notes: 'Stopped early',
    exercises: [{ exercise_id: id, outcome: 'partial', sets: [{ reps: 10, weight_kg: 50 }] }],
  };
  await Promise.all([
    tool('workouts_set_plan', { day, ...plan }),
    app.api(path + '/result', { method: 'PUT', body: result }).then((response) => assert.equal(response.status, 200)),
  ]);
  assert.equal(app.sqlite.prepare('SELECT count(*) AS count FROM workout_days').get().count, 1);
  const saved = await tool('workouts_get_day', { day });
  assert.deepEqual(saved.plan.exercises[0].sets, plan.exercises[0].sets);
  assert.deepEqual(saved.result.exercises[0].sets, result.exercises[0].sets);
  assert.equal(saved.result.notes, result.notes);
  assert.equal(saved.plan.start_time, '18:30');
  assert.deepEqual((await app.api(path, { owner: 'other' })).data, { day, plan: null, result: null });
  assert.equal((await app.api(path, { owner: null })).status, 401);
  assert.equal((await app.api(path + '/plan', { method: 'PUT', mutation: false, body: plan })).status, 403);
  assert.equal((await app.api(path + '/plan', { method: 'PUT', body: {
    ...plan, exercises: [{ exercise_id: id, sets: [{ reps: 0 }] }],
  } })).status, 400);
  assert.equal((await app.api(path + '/plan', { method: 'PUT', body: { ...plan, exercises: [...plan.exercises, ...plan.exercises] } })).status, 400);
  assert.equal((await app.api(path + '/result', { method: 'PUT', body: { ...result, status: 'completed' } })).status, 400);
  assert.equal((await app.api('/api/workouts/batch', add(batch([])))).status, 405);
  const rename = await tool('workouts_update_exercise', { id, name: 'Machine leg press' });
  assert.equal(rename.name, 'Machine leg press');
  await tool('workouts_delete_exercise', { id });
  await tool('workouts_set_plan', { day, ...plan, duration_minutes: 50 });
  const updated = await tool('workouts_get_day', { day });
  assert.equal(updated.plan.exercises[0].name, 'Leg press');
  assert.deepEqual(updated.result, saved.result);
  const days = await tool('workouts_list_days', { from: day, to: day });
  assert.deepEqual(days, { entries: [updated], page: 1, has_more: false });

  const to = '2026-12-06';
  const occupied = '2026-12-07';
  await tool('workouts_set_plan', { day: occupied, duration_minutes: 20, exercises: [] });
  const conflict = await app.rpc('tools/call', toolArgs('workouts_move_day', { day, to: occupied }));
  assert.equal(conflict.isError, true);
  assert.match(conflict.content[0].text, /destination day already has a workout/);
  assert.deepEqual(await tool('workouts_get_day', { day }), updated);
  assert.equal((await app.api(path, { method: 'PATCH', owner: 'other', body: { to } })).status, 404);
  const moved = await tool('workouts_move_day', { day, to });
  assert.deepEqual(moved, { ...updated, day: to });
  assert.deepEqual((await app.api(path)).data, { day, plan: null, result: null });
  assert.deepEqual((await tool('workouts_list_days', { q: 'leg pr', status: 'partial' })).entries, [moved]);
  assert.deepEqual(await tool('workouts_move_day', { day: to, to: day }), updated);

  await tool('workouts_set_result', { day, status: 'skipped', notes: 'Away', exercises: [] });
  const skipped = await tool('workouts_get_day', { day });
  assert.equal(skipped.result.status, 'skipped');
  assert.deepEqual(skipped.plan, updated.plan);
  assert.deepEqual((await app.api('/api/entries?day=' + day)).data, []);
  await tool('workouts_delete_day', { day });
  assert.deepEqual(await tool('workouts_get_day', { day }), { day, plan: null, result: null });
});

test('workout formats preserve legacy rows, validate measurements and copy typed plans into actual results', async (t) => {
  const app = openWorker(t);
  const base = '/api/workouts';
  const [runner, pull, hold, push] = await Promise.all([
    app.api(base + '/exercises', add({ name: 'Running' })),
    app.api(base + '/exercises', add({ name: 'Assisted pull-up', format: 'assisted' })),
    app.api(base + '/exercises', add({ name: 'Plank', format: 'hold' })),
    app.api(base + '/exercises', add({ name: 'Push-up', format: 'bodyweight' })),
  ]).then((list) => list.map(({ data }) => data));
  const legacy = { exercises: [{ exercise_id: runner.id, name: runner.name, sets: [{ reps: 1, weight_kg: null }], notes: '1.7 km' }] };
  app.sqlite.prepare('INSERT INTO workout_days (owner_id, day, plan) VALUES (?, ?, ?)')
    .run('test-owner', day, JSON.stringify(legacy));
  const update = await app.rpc('tools/call', toolArgs('workouts_update_exercise', {
    id: runner.id, name: runner.name, format: 'distance',
  }));
  assert.equal(update.isError, false);
  assert.deepEqual((await app.api(base + '/' + day)).data.plan, { exercises: [{ ...legacy.exercises[0], position: 1 }] });

  const exercises = [
    { exercise_id: runner.id, format: 'distance', sets: [{ distance_km: 1.7 }] },
    { exercise_id: pull.id, sets: [{ reps: 8, assistance_kg: 20 }] },
    { exercise_id: hold.id, sets: [{ duration_seconds: 45 }] },
    { exercise_id: push.id, sets: [{ reps: 12 }] },
  ];
  const result = await app.rpc('tools/call', toolArgs('workouts_set_plan', { day, exercises }));
  assert.equal(result.isError, false, result.content[0].text);
  const plan = JSON.parse(result.content[0].text).plan;
  assert.deepEqual(plan.exercises.map(({ format, sets }) => [format, sets]), [
    ['distance', [{ distance_km: 1.7 }]], ['assisted', [{ reps: 8, assistance_kg: 20 }]],
    ['hold', [{ duration_seconds: 45 }]], ['bodyweight', [{ reps: 12 }]],
  ]);
  const invalidWeight = await app.api(base + '/' + day + '/plan', { method: 'PUT', body: {
    exercises: [{ exercise_id: pull.id, sets: [{ reps: 8, weight_kg: 20 }] }],
  } });
  assert.equal(invalidWeight.status, 400);
  const marked = await app.api(base + '/' + day + '/result/exercises/' + runner.id, { method: 'PATCH', body: { outcome: 'completed' } });
  assert.equal(marked.data.result.exercises[0].format, 'distance');
  assert.deepEqual(marked.data.result.exercises[0].sets, [{ distance_km: 1.7 }]);
});

test('marking exercises links actual sets to the plan and keeps concurrent results', async (t) => {
  const app = openWorker(t);
  const path = '/api/workouts/' + day;
  const catalog = '/api/workouts/exercises';
  const press = (await app.api(catalog, add({ name: 'Press' }))).data;
  const pull = (await app.api(catalog, add({ name: 'Pull-up' }))).data;
  const planned = [
    { exercise_id: press.id, sets: [{ reps: 12, weight_kg: 50 }, { reps: 8, weight_kg: 70 }] },
    { exercise_id: pull.id, sets: [{ reps: 5 }] },
  ];
  assert.equal((await app.api(path + '/plan', { method: 'PUT', body: { exercises: planned } })).status, 200);
  const patch = (id, outcome, owner) => app.api(path + '/result/exercises/' + id, { method: 'PATCH', body: { outcome }, owner });
  assert.equal((await patch(press.id, 'completed', 'other')).status, 404);
  const outcomes = await Promise.all([
    app.rpc('tools/call', toolArgs('workouts_mark_exercise', { day, exercise_id: press.id, outcome: 'completed' })),
    patch(pull.id, 'skipped'),
  ]);
  assert.equal(outcomes[0].isError, false);
  assert.equal(outcomes[1].status, 200);
  const saved = (await app.api(path)).data;
  assert.equal(saved.result.status, 'partial');
  const actual = Object.fromEntries(saved.result.exercises.map((row) => [row.exercise_id, row]));
  assert.deepEqual(actual[press.id].sets, planned[0].sets);
  assert.deepEqual(actual[pull.id].sets, []);
  assert.deepEqual((await patch(press.id, 'completed')).data, saved);
  assert.equal((await patch(press.id, 'skipped')).status, 409);
  assert.deepEqual((await app.api(path)).data.plan, saved.plan);

  const { tools } = await app.rpc('tools/list');
  assert.equal(tools.find(({ name }) => name === 'workouts_set_plan').inputSchema.properties.exercises.items.properties.position.minimum, 1);
  const set = await app.rpc('tools/call', toolArgs('workouts_set_plan', {
    day, exercises: [{ ...planned[0], position: 2 }, { ...planned[1], position: 1 }],
  }));
  assert.equal(set.isError, false, set.content[0].text);
  assert.deepEqual(JSON.parse(set.content[0].text).plan.exercises.map(({ exercise_id, position }) => [exercise_id, position]), [
    [pull.id, 1], [press.id, 2],
  ]);
  assert.equal((await app.api(path + '/plan', { method: 'PUT', body: {
    exercises: planned.map((exercise) => ({ ...exercise, position: 1 })),
  } })).status, 400);
  const order = [pull.id, press.id];
  assert.equal((await app.api(path + '/order', { method: 'PATCH', body: { phase: 'result', exercise_ids: [pull.id] } })).status, 409);
  assert.equal((await app.api(path + '/order', { method: 'PATCH', body: { phase: 'result', exercise_ids: order }, owner: 'other' })).status, 404);
  const reordered = await app.rpc('tools/call', toolArgs('workouts_reorder_exercises', { day, phase: 'result', exercise_ids: order }));
  assert.equal(reordered.isError, false, reordered.content[0].text);
  const stored = (await app.api(path)).data;
  assert.deepEqual(stored.result.exercises, [{ ...actual[pull.id], position: 1 }, { ...actual[press.id], position: 2 }]);
});

test('one workout save accepts pending, adjusted and unplanned exercises atomically', async (t) => {
  const app = openWorker(t);
  const path = '/api/workouts/' + day;
  const [pending, adjusted, extra] = await Promise.all(['Squat', 'Press', 'Pull-up'].map(async (name) =>
    (await app.api('/api/workouts/exercises', add({ name }))).data.id));
  const exercises = [
    { exercise_id: extra, result: { outcome: 'completed', sets: [{ reps: 6 }] } },
    { exercise_id: pending, plan: { sets: [{ reps: 8 }] } },
    { exercise_id: adjusted, plan: { sets: [{ reps: 12 }] }, result: { outcome: 'partial', sets: [{ reps: 9 }] } },
  ];
  const details = { notes: 'One workout' };
  const result = await app.rpc('tools/call', toolArgs('workouts_save_day', { day, details, exercises }));
  assert.equal(result.isError, false, result.content[0].text);
  const saved = (await app.api(path)).data;
  assert.deepEqual(saved.exercise_order, [extra, pending, adjusted]);
  assert.deepEqual(saved.plan.exercises.map(({ exercise_id }) => exercise_id), [pending, adjusted]);
  assert.deepEqual(saved.result.exercises.map(({ exercise_id }) => exercise_id), [extra, adjusted]);
  assert.equal(saved.result.status, 'in_progress');
  assert.equal(saved.details.notes, details.notes);
  const invalid = await app.api(path, { method: 'PUT', body: {
    details: { notes: 'Must not change' }, exercises: [...exercises, exercises[0]],
  } });
  assert.equal(invalid.status, 400);
  assert.deepEqual((await app.api(path)).data, saved);
});

test('food batches retain order and reject workout entries', async (t) => {
  const app = openWorker(t);
  const invalid = batch([food, { ...food, kind: 'workout' }]);
  assert.equal((await app.api('/api/entries/batch', add(invalid))).status, 400);
  assert.deepEqual((await app.api('/api/entries?day=' + day)).data, []);
  const input = batch([food, { ...food, name: 'Soup' }]);
  const saved = await app.api('/api/entries/batch', add(input));
  assert.equal(saved.status, 200);
  assert.deepEqual((await app.api('/api/entries?day=' + day)).data, saved.data.entries);
  assert.equal((await app.api('/api/nutrition/batch', add(input))).data.replayed, true);
  const method = await app.fetch('/api/nutrition/batch');
  assert.equal(method.status, 405);
  assert.equal(method.headers.get('Allow'), 'POST');
  assert.equal((await app.fetch('/api/nutrition/view', { method: 'HEAD' })).status, 405);
});

test('single-entry retries never restore a deleted entry', async (t) => {
  const app = openWorker(t);
  const path = '/api/nutrition/' + crypto.randomUUID();
  const entry = { ...food, day };
  assert.equal((await app.api(path, add(entry))).status, 200);
  assert.equal((await app.api(path, { method: 'DELETE' })).status, 200);
  assert.equal((await app.api(path, add(entry))).data.replayed, true);
  assert.equal((await app.api(path, add({ ...entry, name: 'Changed' }))).status, 409);
  assert.equal((await app.api(path)).status, 404);
});

test('nutrition and workouts work with the overview route disabled', async (t) => {
  const scopedApi = createApi().route('/', nutritionApi).route('/', workoutsApi);
  const app = openWorker(t, (request, { DB }) =>
    scopedApi.fetch(request, { openDb: () => createDbContext(DB, request.headers.get('oai-authenticated-user-id')) }));
  assert.equal((await app.api('/api/entries?day=' + day)).status, 404);
  assert.equal((await app.api('/api/nutrition/batch', add(batch([food])))).status, 200);
  assert.equal((await app.api('/api/workouts/' + day + '/plan', { method: 'PUT', body: { duration_minutes: 30, exercises: [] } })).status, 200);
  assert.deepEqual((await app.api('/api/nutrition?day=' + day)).data.map(({ kind }) => kind), ['food']);
  assert.equal((await app.api('/api/workouts/' + day)).data.plan.duration_minutes, 30);
});

test('portion nutrition uses catalog data, overrides client nutrition and survives catalog changes', async (t) => {
  const app = openWorker(t);
  const per100 = { calories: 46, protein_g: 3.5, fat_g: 1.5, carbs_g: 4.7 };
  const milk = { name: '1.5% Milk', per100, verified: true, reference: 'Label' };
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
  const edit = { method: 'PUT', body: { ...milk, per100: { ...per100, calories: 50 } } };
  assert.equal((await app.api(url, { ...edit, owner: 'other' })).status, 404);
  assert.equal((await app.api(url, { method: 'DELETE', owner: 'other' })).status, 200);
  assert.deepEqual((await app.api(url)).data, product.data);
  assert.equal((await app.api(url, edit)).status, 200);
  assert.equal((await app.api(url, { method: 'DELETE' })).status, 200);

  const replay = await app.api('/api/nutrition/batch', add(input));
  assert.equal(replay.data.replayed, true);
  assert.deepEqual(replay.data.entries[0].details.nutrition, expected);
  assert.equal((await app.api('/api/nutrition/batch', add({ ...input, entries: [{ grams: 200, source }] }))).status, 409);

  const mixedView = await app.api('/api/entries/view?from=' + day + '&to=' + day);
  assert.deepEqual(mixedView.data.totals[day].food.nutrition, expected);
  const mealUrl = '/api/nutrition/' + entry.id;
  assert.equal((await app.api(mealUrl, { method: 'DELETE', owner: 'other' })).status, 200);
  assert.deepEqual((await app.api(mealUrl)).data, entry);
  assert.equal((await app.api(mealUrl, { method: 'DELETE' })).status, 200);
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
  const cheese = await tool('nutrition_add_product', { name: 'Cottage cheese', per100: cheeseNutrition });
  const updatedCheese = await tool('nutrition_update_product', {
    id: cheese.id, data: { name: 'Cottage cheese', per100: cheeseNutrition, verified: true, reference: 'Label' },
  });
  assert.equal(updatedCheese.verified, true);
  assert.equal((await tool('nutrition_get_product', { id: cheese.id })).reference, 'Label');
  assert.equal((await tool('nutrition_list_products', {})).entries[0].id, cheese.id);
  const ingredients = [
    { product_id: cheese.id, grams: 150 },
    { name: 'Applesauce', per100: applesNutrition, grams: 50 },
  ];
  const recipe = await tool('nutrition_add_recipe', {
    name: 'Cottage cheese dessert', instructions: 'Mix.', yield_grams: 175, ingredients,
  });
  assert.deepEqual(recipe.nutrition, { calories: 175, protein_g: 18, fat_g: 6, carbs_g: 12.25 });
  assert.equal((await tool('nutrition_get_recipe', { id: recipe.id })).instructions, 'Mix.');
  assert.equal((await tool('nutrition_list_recipes', {})).entries[0].id, recipe.id);
  await tool('nutrition_delete_product', { id: cheese.id });
  const edited = await tool('nutrition_update_recipe', {
    id: recipe.id, data: { name: recipe.name, instructions: 'Chill.', yield_grams: 175, ingredients },
  });
  assert.equal(edited.instructions, 'Chill.');
  assert.deepEqual(edited.nutrition, recipe.nutrition);

  const added = await tool('nutrition_add_meals', batch([{ grams: 87.5, source: { type: 'recipe', id: recipe.id } }]));
  assert.equal(added.added, 1);
  const { entries } = await tool('nutrition_list_meals', { day });
  assert.deepEqual(entries[0].details.nutrition, { calories: 87.5, protein_g: 9, fat_g: 3, carbs_g: 6.13 });
  await tool('nutrition_delete_recipe', { id: recipe.id });
  assert.equal((await tool('nutrition_get_meal', { id: entries[0].id })).details.nutrition.calories, 87.5);
  const to = '2026-12-06';
  const moved = await tool('nutrition_move_meal', { id: entries[0].id, day: to });
  assert.deepEqual(moved, { ...entries[0], day: to });
  assert.deepEqual((await tool('nutrition_list_meals', { day })).entries, []);
  assert.deepEqual((await tool('nutrition_list_meals', { q: 'cheese', from: day, to, source: 'recipe' })).entries, [moved]);
  assert.equal((await app.api('/api/nutrition/' + moved.id, { method: 'PATCH', owner: 'other', body: { day } })).status, 404);
  await tool('nutrition_update_meal', {
    id: entries[0].id, data: { day, name: 'Dessert', grams: 80, nutrition: entries[0].details.nutrition },
  });
  assert.equal((await tool('nutrition_get_meal', { id: entries[0].id })).name, 'Dessert');
  await tool('nutrition_delete_meal', { id: entries[0].id });
  assert.deepEqual((await tool('nutrition_list_meals', { day })).entries, []);
});

test('custom portions require complete nutrition and contribute precise totals', async (t) => {
  const app = openWorker(t);
  assert.equal((await app.api('/api/nutrition', add({ day, name: 'Calories only', amount: 100 }))).status, 400);
  const precise = { calories: 123.45, protein_g: 10, fat_g: 3, carbs_g: 15 };
  const item = { kind: 'food', name: 'Salad', grams: 125, nutrition: precise };
  const added = await app.api('/api/entries/batch', add(batch([item])));
  assert.equal(added.status, 200);
  assert.equal(added.data.entries[0].details.grams, 125);
  const invalid = await app.api('/api/nutrition/batch', add(batch([{ ...item, nutrition: { calories: 123 } }])));
  assert.equal(invalid.status, 400);
  const { data } = await app.api('/api/nutrition/view?from=' + day + '&to=' + day);
  assert.deepEqual(data.totals[day].food.nutrition, precise);
});

test('job overview counts applications by the Stockholm calendar month and separates vacancies awaiting review', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-30T23:15:00Z') });
  const app = openWorker(t);
  const vacancies = '/api/jobs/vacancies';
  const profile = { name: 'IT', description: 'Support roles', active: true };
  const { data: { id } } = await app.api('/api/jobs/profiles', add(profile));
  const entry = { profile_id: id, title: 'Technician', employer: 'Test employer', location: 'Stockholm', notes: 'Demo' };
  const { data: { entries } } = await app.api(vacancies, add({
    entries: ['current', 'last-month', 'undated', 'review', 'removed'].map((key) => ({
      ...entry, source_url: 'https://example.test/' + key, deadline: key === 'review' ? '2026-12-07' : null,
    })),
  }));
  const [current, previous, undated, review, removed] = entries.map(({ id }) => vacancies + '/' + id);
  const patch = (path, body) => app.api(path, { method: 'PATCH', body });
  assert.equal((await patch(current, { status: 'applied' })).data.applied_on, '2026-12-01');
  await patch(previous, { status: 'applied', applied_on: '2026-11-30' });
  await patch(undated, { status: 'rejected' });
  assert.equal((await patch(review, { applied_on: '2026-12-02' })).status, 400);
  await app.api(removed, { method: 'DELETE' });
  assert.equal((await patch(current, { status: 'rejected' })).data.applied_on, '2026-12-01');
  const overview = '/api/overview?day=2026-11-30';
  assert.deepEqual((await app.api(overview)).data.jobs, {
    found_today: 5, needs_review: 1, due_soon: 1, applications_month: 1, undated_applications: 1, month: '2026-12',
  });
  assert.equal((await app.api(overview, { owner: 'other' })).data.jobs.found_today, 0);
  t.mock.timers.setTime(Date.parse('2026-12-01T23:15:00Z'));
  assert.equal((await patch(current, { status: 'applied' })).data.applied_on, '2026-12-01');
  await patch(undated, { applied_on: '2026-12-02' });
  await app.api(current, { method: 'DELETE' });
  assert.equal((await app.api(overview)).data.jobs.applications_month, 2);
  t.mock.timers.setTime(Date.parse('2026-12-31T23:15:00Z'));
  const january = (await app.api(overview)).data.jobs;
  assert.equal(january.month, '2027-01');
  assert.equal(january.applications_month, 0);
  assert.equal(january.needs_review, 1);
});

test('job search shares profiles and deduplicated vacancy history between MCP and HTTP', async (t) => {
  const app = openWorker(t);
  const profiles = '/api/jobs/profiles';
  const vacancies = '/api/jobs/vacancies';
  const cv = btoa('%PDF-1.7\nSynthetic CV');
  const input = {
    name: 'IT', description: 'Support and systems roles', locations: 'Göteborg',
    instructions: 'Prefer permanent jobs', cv_text: 'Three years in support', cv_pdf: cv, active: true,
  };
  const created = await app.api(profiles, add(input));
  assert.equal(created.status, 201);
  const { id } = created.data;
  const profile = profiles + '/' + id;
  const { tools } = await app.rpc('tools/list');
  assert.ok(tools.find(({ name }) => name === 'jobs_add_vacancies').inputSchema.required.includes('task_id'));
  for (const name of ['jobs_add_profile', 'jobs_update_profile', 'jobs_delete_profile']) {
    assert.ok(tools.find((tool) => tool.name === name).inputSchema.required.includes('task_id'));
  }
  const call = (name, args, owner) => app.rpc('tools/call', toolArgs(name, args), owner);
  const success = async (name, args, owner) => {
    const result = await call(name, args, owner);
    assert.equal(result.isError, false, result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  assert.deepEqual((await success('jobs_list_profiles', {})).entries, [{ id, name: 'IT', active: true }]);
  assert.deepEqual((await success('jobs_list_profiles', {}, 'other')).entries, []);
  assert.equal((await success('jobs_get_profile', { profile_id: id })).cv_text, input.cv_text);
  assert.equal((await call('jobs_get_profile', { profile_id: id }, 'other')).isError, true);
  assert.equal((await app.api(profile + '/cv', { owner: 'other' })).status, 404);
  assert.equal(await (await app.fetch(profile + '/cv')).text(), atob(cv));
  const updatedProfile = await success('jobs_update_profile', { profile_id: id, locations: 'Göteborg or remote' });
  assert.equal(updatedProfile.locations, 'Göteborg or remote');
  assert.equal(updatedProfile.cv_text, input.cv_text);
  assert.equal(updatedProfile.has_pdf, true);
  assert.equal((await call('jobs_update_profile', { profile_id: id, active: false }, 'other')).isError, true);
  assert.equal((await call('jobs_update_profile', { profile_id: id })).isError, true);
  const extra = await success('jobs_add_profile', { name: 'Assembly', description: 'Entry-level assembly work' });
  assert.equal(extra.active, true);
  assert.equal((await app.api(profiles + '/' + extra.id)).data.name, extra.name);

  const entry = {
    profile_id: id, title: 'IT technician', employer: 'Test employer', location: 'Göteborg',
    source_url: 'https://example.test/it?utm_source=feed', platsbanken_url: 'https://arbetsformedlingen.se/platsbanken/annonser/42',
    notes: 'Requires help desk experience', posted_on: '2026-12-01',
  };
  const args = { entries: [entry] };
  assert.equal((await call('jobs_add_vacancies', args, 'other')).isError, true);
  assert.equal((await call('jobs_add_vacancies', { entries: [entry, { ...entry, profile_id: crypto.randomUUID() }] })).isError, true);
  assert.deepEqual((await app.api(vacancies)).data.entries, []);
  const first = await success('jobs_add_vacancies', args);
  assert.equal(first.added, 1);
  const vacancyId = first.entries[0].id;
  const vacancy = vacancies + '/' + vacancyId;
  assert.equal((await success('jobs_add_vacancies', { entries: [{ ...entry, source_url: entry.platsbanken_url }] })).skipped, 1);
  assert.equal((await app.api(vacancies + '?q=' + encodeURIComponent('GÖTEBORG'))).data.entries.length, 1);
  assert.equal((await app.api(vacancy)).data.notes, entry.notes);
  assert.equal((await app.api(vacancy, { method: 'PATCH', body: { status: 'applied' }, owner: 'other' })).status, 404);
  assert.equal((await call('jobs_update_vacancy', { id: vacancyId, title: 'Forbidden' }, 'other')).isError, true);
  const edited = await success('jobs_update_vacancy', {
    id: vacancyId, status: 'applied', applied_on: '2020-12-05', title: 'IT analyst', notes: 'Updated criteria', posted_on: null,
  });
  assert.equal(edited.applied_on, '2020-12-05');
  assert.equal(edited.posted_on, null);
  assert.equal((await success('jobs_get_vacancy', { id: vacancyId })).notes, 'Updated criteria');
  assert.equal((await success('jobs_list_vacancies', { q: 'ANALYST', status: 'applied', visibility: 'visible' })).entries[0].id, vacancyId);
  const duplicate = await success('jobs_add_vacancies', { entries: [{ ...entry, source_url: 'https://example.test/other', platsbanken_url: undefined }] });
  const duplicateId = duplicate.entries[0].id;
  assert.equal((await call('jobs_update_vacancy', { id: duplicateId, source_url: entry.source_url, notes: 'Must not be partially saved' })).isError, true);
  assert.equal((await success('jobs_get_vacancy', { id: duplicateId })).notes, entry.notes);
  assert.equal((await success('jobs_add_vacancies', args)).skipped, 1);
  assert.equal((await app.api(vacancy)).data.status, 'applied');
  assert.equal((await call('jobs_delete_vacancy', { id: vacancyId }, 'other')).isError, true);
  assert.deepEqual(await success('jobs_delete_vacancy', { id: vacancyId }), { removed: true });
  assert.equal((await app.api(vacancy, { method: 'DELETE' })).status, 200);
  assert.equal((await app.api(vacancy)).status, 404);
  assert.deepEqual((await app.api(vacancies)).data.entries.map(({ id }) => id), [duplicateId]);
  const history = await success('jobs_list_vacancies', {});
  assert.equal(history.entries.length, 2);
  assert.ok(history.entries.find(({ id }) => id === vacancyId).removed_at);
  assert.equal((await success('jobs_list_vacancies', { visibility: 'removed', q: 'analyst' })).entries.length, 1);
  assert.equal((await success('jobs_list_vacancies', { visibility: 'visible', q: 'analyst' })).entries.length, 0);
  assert.equal((await success('jobs_add_vacancies', args)).skipped, 1);

  const { cv_pdf, ...edit } = input;
  assert.equal((await app.api(profile, { method: 'PUT', body: { ...edit, active: false } })).data.has_pdf, true);
  assert.equal((await call('jobs_add_vacancies', args)).isError, true);
  assert.equal((await app.api(profile, { method: 'PUT', body: { ...edit, cv_pdf: null } })).data.has_pdf, false);
  assert.equal((await app.api(profile + '/cv')).status, 404);
  assert.equal((await call('jobs_delete_profile', { profile_id: id }, 'other')).isError, true);
  assert.deepEqual(await success('jobs_delete_profile', { profile_id: id }), { id, removed: true });
  assert.deepEqual(await success('jobs_delete_profile', { profile_id: id }), { id, removed: true });
  assert.deepEqual((await success('jobs_list_profiles', {})).entries, [{ id: extra.id, name: extra.name, active: true }]);
  assert.equal((await app.api(profile)).status, 404);
  assert.equal((await call('jobs_update_profile', { profile_id: id, active: true })).isError, true);
  assert.equal((await success('jobs_list_vacancies', { profile_id: id })).entries[0].profile_name, input.name);
});

test('MCP filters long lists before paging and isolates searches by account', async (t) => {
  const app = openWorker(t);
  const call = (name, args, owner) => app.rpc('tools/call', toolArgs(name, args), owner);
  const success = async (name, args, owner) => {
    const result = await call(name, args, owner);
    assert.equal(result.isError, false, result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  const post = async (path, body, owner) => {
    const response = await app.api(path, { ...add(body), owner });
    assert.equal(response.status, 201, JSON.stringify(response.data));
    return response.data;
  };
  const { nutrition } = food;
  const meal = { day, name: 'Завтрак', grams: 100, nutrition };
  const product = { name: 'Завтрак', per100: nutrition, verified: true, unit: { label: 'bowl', grams: 100 } };
  const recipe = { name: 'Завтрак', ingredients: [{ name: 'Oats', grams: 100, per100: nutrition }] };
  const profile = { name: 'Завтрак', description: 'Повар', active: true };
  const exercise = { name: 'Разминка', format: 'hold' };
  const vacancy = { title: 'Повар', employer: 'Test', location: 'Stockholm', notes: 'Test vacancy' };
  const signedInProfile = await post('/api/jobs/profiles', { ...profile, active: false });
  await Promise.all([
    post('/api/nutrition', meal, 'other'),
    post('/api/nutrition/products', product, 'other'),
    post('/api/nutrition/recipes', recipe, 'other'),
    post('/api/jobs/profiles', profile, 'other'),
    post('/api/workouts/exercises', exercise, 'other'),
    post('/api/nutrition/products', { ...product, verified: false }),
    post('/api/nutrition/recipes', { ...recipe, yield_units: 1, unit_label: 'bowl' }),
    post('/api/workouts/exercises', { ...exercise, format: 'distance' }),
  ]);
  const vacancies = [];
  for (let index = 1; index <= 26; index++) {
    const [exerciseRow] = await Promise.all([
      post('/api/workouts/exercises', { ...exercise, name: exercise.name + ' ' + index }),
      post('/api/nutrition', { ...meal, name: meal.name + ' ' + index }),
      post('/api/nutrition/products', { ...product, name: product.name + ' ' + index }),
      post('/api/nutrition/recipes', { ...recipe, name: recipe.name + ' ' + index }),
      post('/api/jobs/profiles', { ...profile, name: profile.name + ' ' + index }),
    ]);
    const date = '2026-12-' + String(index).padStart(2, '0');
    const plan = { exercises: [{ exercise_id: exerciseRow.id, sets: [{ duration_seconds: 30 }] }] };
    assert.equal((await app.api('/api/workouts/' + date + '/plan', { method: 'PUT', body: plan })).status, 200);
    vacancies.push({ ...vacancy, profile_id: signedInProfile.id, source_url: 'https://example.test/job/' + index });
  }
  await success('jobs_update_profile', { profile_id: signedInProfile.id, active: true });
  await success('jobs_add_vacancies', { entries: vacancies.slice(0, 20) });
  await success('jobs_add_vacancies', { entries: vacancies.slice(20) });
  await success('jobs_update_profile', { profile_id: signedInProfile.id, active: false });

  const queries = {
    nutrition_list_meals: { q: 'ЗАВТ', day, source: 'manual' },
    nutrition_list_products: { q: 'ЗАВТ', verified: true, has_unit: true },
    nutrition_list_recipes: { q: 'ЗАВТ', has_unit: false },
    workouts_list_exercises: { q: 'РАЗМ', format: 'hold' },
    workouts_list_days: { q: 'РАЗМ', from: '2026-12-01', to: '2026-12-31', status: 'planned' },
    jobs_list_profiles: { q: 'ПОВ', active: true },
    jobs_list_vacancies: { q: 'ПОВАР', status: 'new', visibility: 'visible', profile_id: signedInProfile.id },
  };
  for (const [name, filters] of Object.entries(queries)) {
    const first = await success(name, filters);
    const second = await success(name, { ...filters, page: 2 });
    const missing = await success(name, { ...filters, page: 3 });
    assert.deepEqual([first.entries.length, first.page, first.has_more], [25, 1, true], name);
    assert.deepEqual([second.entries.length, second.page, second.has_more], [1, 2, false], name);
    assert.deepEqual(missing.entries, [], name);
    const keys = [...first.entries, ...second.entries].map((row) => row.id ?? row.day);
    assert.equal(new Set(keys).size, 26, name);
    assert.equal((await call(name, { ...filters, page: 0 })).isError, true, name);
    const other = await success(name, { ...filters, page: 2 }, 'other');
    assert.deepEqual(other.entries, [], name);
  }
  assert.deepEqual((await success('workouts_list_days', queries.workouts_list_days, 'other')).entries, []);
  assert.deepEqual((await success('jobs_list_vacancies', queries.jobs_list_vacancies, 'other')).entries, []);
  assert.equal((await call('nutrition_list_meals', { day, from: day })).isError, true);
  assert.equal((await call('workouts_list_days', { from: '2026-12-31', to: day })).isError, true);
});

test('record search migration indexes records saved before the upgrade', async (t) => {
  const searchMigration = migrations.findIndex(({ tag }) => tag === '0014_record_search');
  const app = openWorker(t, worker.fetch, migrations.slice(0, searchMigration));
  const { data: exercise } = await app.api('/api/workouts/exercises', add({ name: 'Разминка', format: 'hold' }));
  app.sqlite.prepare('INSERT INTO workout_days (owner_id, day, plan) VALUES (?, ?, ?)')
    .run('test-owner', day, JSON.stringify({
      start_time: '18:30', duration_minutes: 30, notes: 'Legacy notes',
      exercises: [{ exercise_id: exercise.id, name: exercise.name, format: 'hold', sets: [{ duration_seconds: 30 }] }],
    }));
  assert.equal((await app.api('/api/nutrition', add({ ...food, day }))).status, 201);
  assert.equal((await app.api('/api/jobs/profiles', add({ name: 'IT', description: 'Support', active: true }))).status, 201);
  for (const { sql } of migrations.slice(searchMigration)) app.sqlite.exec(sql);
  assert.deepEqual((await app.api('/api/workouts/' + day)).data.details, {
    start_time: '18:30', duration_minutes: 30, notes: 'Legacy notes',
  });

  for (const [name, query] of [
    ['nutrition_list_meals', 'oatm'],
    ['workouts_list_days', 'РАЗМ'],
    ['workouts_list_exercises', 'РАЗМ'],
    ['jobs_list_profiles', 'supp'],
  ]) {
    const result = await app.rpc('tools/call', toolArgs(name, { q: query }));
    assert.equal(result.isError, false, result.content[0].text);
    assert.equal(JSON.parse(result.content[0].text).entries.length, 1, name);
  }
});

test('vocabulary shares decks, deduplicated cards and interval progress across HTTP and MCP', async (t) => {
  const app = openWorker(t);
  const base = '/api/vocabulary';
  const success = async (name, args) => {
    const result = await app.rpc('tools/call', toolArgs('vocabulary_' + name, args));
    assert.equal(result.isError, false, result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  const { tools } = await app.rawRpc('tools/list');
  const list = tools.find(({ name }) => name === 'vocabulary_list_words');
  assert.deepEqual(list.inputSchema.required, ['deck_id', 'task_id']);

  const deck = await success('add_deck', { name: 'Swedish' });
  const { data: destination } = await app.api(base + '/decks', add({ name: 'Travel' }));
  const words = base + '/decks/' + deck.id + '/words';
  const input = {
    term: 'Åka tåg', translation: 'Ехать поездом',
    examples: ['Vi ska åka tåg till Malmö.', 'Hon brukar åka tåg.'],
  };
  const mixed = await app.api(words, add({ entries: [input, { ...input, examples: [] }] }));
  assert.equal(mixed.status, 400);
  const saved = await success('add_words', {
    deck_id: deck.id, entries: [input, { ...input, term: 'A\u030AKa   TÅG', translation: 'Duplicate' }],
  });
  assert.equal(saved.added, 1);
  assert.equal(saved.skipped, 1);
  const [word] = saved.entries;
  const path = base + '/words/' + word.id;
  assert.equal(word.status, 'new');
  assert.equal(word.level, 0);
  assert.deepEqual(word.examples, input.examples);
  assert.deepEqual((await success('list_words', { deck_id: deck.id, q: 'ПОЕЗД', status: 'due' })).entries, [word]);
  assert.deepEqual((await app.api(base + '/decks')).data.entries.find(({ id }) => id === deck.id), {
    ...deck, total: 1, due: 1, new: 1, learning: 0, learned: 0,
  });

  assert.equal((await app.api(words, { owner: 'other' })).status, 404);
  assert.equal((await app.api(words, { ...add({ entries: [input] }), owner: 'other' })).status, 404);
  assert.equal((await app.api(path, { owner: 'other' })).status, 404);
  assert.equal((await app.api(path + '/review', { ...add({ rating: 'good', review_count: 0 }), owner: 'other' })).status, 404);
  assert.equal((await app.api(base + '/decks', { owner: '' })).status, 401);

  const first = await success('review_word', { id: word.id, rating: 'again', review_count: 0 });
  assert.equal(first.interval_minutes, 10);
  assert.equal(first.review_count, 1);
  assert.equal(first.status, 'learning');
  assert.equal(first.level, 1);
  assert.ok(Date.parse(first.due_at) > Date.now());
  assert.equal((await app.api(path + '/review', add({ rating: 'easy', review_count: 1 }))).status, 409);
  assert.deepEqual((await app.api(words + '?status=due')).data.entries, []);

  for (const [count, interval] of [[1, 4], [2, 12], [3, 36]]) {
    app.sqlite.prepare('UPDATE vocabulary_words SET due_at = 0 WHERE id = ?').run(word.id);
    const outcomes = await Promise.all([
      app.api(path + '/review', add({ rating: 'easy', review_count: count })),
      app.api(path + '/review', add({ rating: 'easy', review_count: count })),
    ]);
    assert.deepEqual(outcomes.map(({ status }) => status).sort(), [200, 409]);
    assert.equal(outcomes.find(({ status }) => status === 200).data.interval_minutes, interval * 1440);
  }
  assert.equal((await success('list_words', { deck_id: deck.id, status: 'learned' })).entries[0].id, word.id);

  const replay = await success('add_words', { deck_id: deck.id, entries: [input] });
  assert.deepEqual(replay, { added: 0, skipped: 1, entries: [] });
  const moved = await success('update_word', { ...input, id: word.id, deck_id: destination.id, translation: 'Ездить поездом' });
  assert.equal(moved.status, 'learned');
  assert.equal(moved.level, 5);
  assert.equal(moved.review_count, 4);
  assert.deepEqual((await app.api(words)).data.entries, []);
  assert.deepEqual((await app.api(path)).data, moved);

  await success('update_deck', { deck_id: destination.id, name: 'Swedish travel' });
  await success('delete_deck', { deck_id: destination.id });
  assert.equal((await app.api(path)).status, 404);
});
