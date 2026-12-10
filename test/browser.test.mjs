import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { chromium } from 'playwright';
import { migrations, statements } from '../scripts/migrations.mjs';

const staging = process.env.STRIDE_STAGING_URL;
const storageState = process.env.STRIDE_STAGING_STORAGE_STATE;

async function startTestSite(t, { localOnly = false } = {}) {
  if (!localOnly && (staging || storageState)) {
    assert.ok(staging && storageState, 'Set both STRIDE_STAGING_URL and STRIDE_STAGING_STORAGE_STATE.');
    return { origin: staging, storageState };
  }

  const worker = new Miniflare({
    modules: true,
    scriptPath: fileURLToPath(new URL('../dist/server/index.js', import.meta.url)),
    compatibilityDate: '2026-07-01',
    host: '127.0.0.1',
    port: 0,
    d1Databases: { DB: 'stride-browser-test' },
  });
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB');
  for (const migration of migrations) {
    await db.batch(statements(migration).map((sql) => db.prepare(sql)));
  }
  return {
    origin: (await worker.ready).origin,
    extraHTTPHeaders: { 'oai-authenticated-user-id': 'local-browser-test' },
  };
}

test('overview shows read-only daily totals, a planned workout, and a paginated agent journal', { timeout: 60000 }, async (t) => {
  const { origin, ...contextOptions } = await startTestSite(t, { localOnly: true });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: origin, ...contextOptions });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const day = '2026-12-06';
  const headers = { 'X-Forma-Request': '1' };
  const plan = await page.request.put('/api/workouts/' + day + '/plan', { headers, data: {
    start_time: '18:30', duration_minutes: 45, exercises: [],
  } });
  assert.ok(plan.ok(), await plan.text());
  const future = await page.request.put('/api/workouts/2026-12-11/plan', { headers, data: {
    start_time: '17:00', duration_minutes: 35, notes: 'Intervals', exercises: [],
  } });
  assert.ok(future.ok(), await future.text());
  const tool = async (name, args) => {
    const response = await page.request.post('/mcp', { data: {
      jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args },
    } });
    const { result } = await response.json();
    assert.equal(result.isError, false, result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  const breakfast = await tool('journal_start_task', { title: 'Log breakfast' });
  await tool('nutrition_list_products', breakfast);
  await tool('nutrition_add_meals', {
    ...breakfast, day, batch_id: crypto.randomUUID(),
    entries: [{ name: 'Oatmeal', grams: 250, nutrition: { calories: 350, protein_g: 10, fat_g: 8, carbs_g: 56 } }],
  });
  const foundMeals = await tool('nutrition_list_meals', { ...breakfast, day, q: 'oatm', source: 'manual' });
  assert.equal(foundMeals.entries[0].name, 'Oatmeal');
  await tool('journal_finish_task', { ...breakfast, summary: 'Logged oatmeal for breakfast.' });
  for (let index = 1; index <= 8; index++) {
    const task = await tool('journal_start_task', { title: 'Review workouts ' + index });
    if (index === 1) {
      await tool('workouts_move_day', { ...task, day: '2026-12-11', to: '2026-12-10' });
      const { entries } = await tool('workouts_list_days', { ...task, q: 'interv', status: 'planned' });
      assert.deepEqual(entries.map(({ day }) => day), ['2026-12-10']);
    }
    await tool('workouts_get_day', { ...task, day });
    await tool('journal_finish_task', { ...task, summary: 'Reviewed workouts ' + index + '.' });
  }

  await page.goto('/?day=' + day);
  const nutrition = page.getByRole('region', { name: 'Daily nutrition' });
  const workouts = page.getByRole('region', { name: 'Workouts' });
  const journal = page.getByRole('region', { name: 'Agent journal' });
  await nutrition.getByText('350', { exact: true }).waitFor();
  await workouts.getByText('Planned', { exact: true }).waitFor();
  await workouts.getByText('18:30 · 45 min', { exact: true }).waitFor();
  await workouts.getByText('Thu, Dec 10 · 17:00 · 35 min', { exact: true }).waitFor();
  await journal.getByText('Page 1', { exact: true }).waitFor();
  assert.equal(await journal.getByRole('listitem').count(), 8);
  const firstPage = await journal.getByRole('listitem').allTextContents();
  await journal.getByRole('button', { name: 'Next' }).click();
  await journal.getByText('Page 2', { exact: true }).waitFor();
  const secondPage = await journal.getByRole('listitem').allTextContents();
  assert.equal(secondPage.length, 1);
  assert.equal(firstPage.filter((text) => text.includes('Logged oatmeal for breakfast.')).length +
    secondPage.filter((text) => text.includes('Logged oatmeal for breakfast.')).length, 1);
  await journal.getByRole('button', { name: 'Previous' }).click();
  await journal.getByText('Page 1', { exact: true }).waitFor();
  assert.equal(await page.locator('main form').count(), 1);
  await journal.getByLabel('Search journal').fill('oat');
  await journal.getByRole('button', { name: 'Search', exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('.journal-entries li').length === 1);
  await journal.getByText('Logged oatmeal for breakfast.').waitFor();
  assert.equal(await journal.getByRole('listitem').count(), 1);
  await journal.getByText('Filters and sorting').click();
  await journal.getByLabel('Status').selectOption('in_progress');
  await journal.getByText('No journal entries match these filters.').waitFor();
  await journal.getByRole('button', { name: 'Clear filters' }).click();
  await journal.getByText('Page 1', { exact: true }).waitFor();
  await journal.getByLabel('Sort by').selectOption('oldest');
  await page.waitForFunction((text) => document.querySelector('.journal-entries li')?.textContent === text, secondPage[0]);
  await journal.getByLabel('Through').fill('2025-01-01');
  await journal.getByRole('button', { name: 'Search', exact: true }).click();
  await journal.getByText('No journal entries match these filters.').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.deepEqual(errors, []);
});

test('browser plans a workout next week and records a partial result with separate sets', { timeout: 60000 }, async (t) => {
  const { origin, ...contextOptions } = await startTestSite(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: origin, ...contextOptions });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const tag = crypto.randomUUID().slice(0, 7);
  const press = 'Leg press ' + tag;
  const pull = 'Pull-up ' + tag;
  const headers = { 'X-Forma-Request': '1' };
  const day = '2099-12-09';
  const path = '/api/workouts/' + day;
  const ids = [];
  const previous = await page.request.get(path);
  assert.deepEqual(await previous.json(), { day, plan: null, result: null });

  try {
    await page.goto('/workouts?day=2099-12-02');
    const submenu = page.getByRole('navigation', { name: 'Workouts — submenu' });
    assert.equal(await submenu.getByRole('link', { name: 'Diary' }).getAttribute('aria-current'), 'page');
    await submenu.getByRole('link', { name: 'Exercises' }).click();
    const exerciseForm = page.getByRole('form', { name: 'Exercise' });
    await exerciseForm.getByLabel('Exercise name').fill(press);
    const [created] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/api/workouts/exercises') && response.request().method() === 'POST'),
      exerciseForm.getByRole('button', { name: 'Add exercise' }).click(),
    ]);
    assert.ok(created.ok(), await created.text());
    ids.push((await created.json()).id);
    await exerciseForm.getByRole('button', { name: 'Save exercise' }).waitFor();
    await page.getByRole('button', { name: 'New exercise', exact: true }).click();
    await exerciseForm.getByLabel('Exercise name').fill(pull);
    const [addedPull] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/api/workouts/exercises') && response.request().method() === 'POST'),
      exerciseForm.getByRole('button', { name: 'Add exercise' }).click(),
    ]);
    assert.ok(addedPull.ok(), await addedPull.text());
    ids.push((await addedPull.json()).id);

    await page.goto('/workouts?day=2099-12-02');
    await page.getByRole('button', { name: 'Next week' }).click();
    assert.equal(new URL(page.url()).searchParams.get('day'), '2099-12-02');
    await page.getByRole('region', { name: 'Workout calendar' }).getByRole('button', { name: /December 9, 2099/ }).click();
    assert.equal(new URL(page.url()).searchParams.get('day'), day);
    await page.getByRole('link', { name: 'Add workout' }).click();
    const form = page.getByRole('form', { name: 'Workout' });
    const set = (index) => form.getByRole('group', { name: 'Set ' + index, exact: true });
    const pick = async (id) => {
      await form.getByLabel('Exercise from catalog').selectOption(id);
      await form.getByRole('button', { name: 'Add exercise' }).click();
    };
    const drag = async (source, target, touch = false) => {
      await source.scrollIntoViewIfNeeded();
      const start = await source.boundingBox();
      const end = await target.boundingBox();
      const from = { x: start.x + start.width / 2, y: start.y + start.height / 2 };
      const to = { x: end.x + end.width / 2, y: end.y + end.height / 2 };
      if (touch) {
        const cdp = await context.newCDPSession(page);
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
        await cdp.detach();
      } else {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 8 });
        await page.mouse.up();
      }
    };
    const editRow = (name) => form.locator('.editor-rows li').filter({ hasText: name });
    await form.getByLabel('Duration, min').fill('45');
    await form.getByLabel('Start time').fill('18:30');
    await form.getByLabel('Workout notes').fill('Shared workout note');
    await pick(ids[0]);
    await set(1).getByLabel('Reps').fill('12');
    await set(1).getByLabel('Weight, kg').fill('40');
    await form.getByRole('button', { name: 'Add set' }).click();
    await set(2).getByLabel('Reps').fill('8');
    await set(2).getByLabel('Weight, kg').fill('50');
    await pick(ids[1]);
    await set(1).getByLabel('Reps').fill('5');
    await drag(editRow(pull).getByRole('button', { name: 'Reorder exercise' }), editRow(press));
    await form.getByRole('button', { name: 'Save workout' }).click();
    const planTab = page.getByRole('tab', { name: /^Plan/ });
    const workoutTab = page.getByRole('tab', { name: /^Workout/ });
    const planPanel = page.getByRole('tabpanel', { name: /^Plan/ });
    const workoutPanel = page.getByRole('tabpanel', { name: /^Workout/ });
    const pressRow = planPanel.getByRole('article', { name: press });
    const pullRow = planPanel.getByRole('article', { name: pull });
    const pressResult = workoutPanel.getByRole('article', { name: press });
    const pullResult = workoutPanel.getByRole('article', { name: pull });
    await pressRow.waitFor();
    const cardBackground = (card) => card.evaluate((element) => getComputedStyle(element).backgroundColor);
    const planCardBackground = await cardBackground(pressRow);
    assert.equal(await planPanel.locator('.workout-position').count(), 0);
    await page.locator('.workout-day-heading').getByText('Shared workout note').waitFor();
    assert.equal(await planPanel.getByText('Shared workout note').count(), 0);
    const tabs = page.getByRole('tablist', { name: 'Workout phases' });
    const tabBounds = await tabs.boundingBox();
    const panelBounds = await planPanel.boundingBox();
    assert.ok(Math.abs((tabBounds.x + tabBounds.width / 2) - (panelBounds.x + panelBounds.width / 2)) <= 1);
    assert.equal(await planTab.getAttribute('aria-selected'), 'true');
    assert.equal(await planTab.locator('.workout-tab-count').textContent(), '2');
    assert.equal(await workoutTab.locator('.workout-tab-count').textContent(), '0');
    assert.equal(await workoutPanel.isVisible(), false);
    await planTab.press('ArrowRight');
    await workoutPanel.getByText('No exercises recorded yet.').waitFor();
    assert.equal(await workoutTab.evaluate((tab) => tab === document.activeElement), true);
    await workoutTab.press('ArrowLeft');
    await pressRow.waitFor();
    assert.deepEqual(await planPanel.getByRole('article').evaluateAll((rows) => rows.map((row) => row.getAttribute('aria-label'))), [pull, press]);
    await drag(pressRow.getByRole('button', { name: 'Reorder exercise' }), pullRow);
    await page.getByText('Exercise order saved.').waitFor();
    assert.equal(await (await page.request.get(path)).json().then(({ plan }) => plan.exercises[0].exercise_id), ids[0]);
    await drag(pullRow.getByRole('button', { name: 'Reorder exercise' }), pressRow);
    await planPanel.getByRole('article').first().getByText(pull, { exact: true }).waitFor();
    assert.equal(await pressRow.locator('details').getAttribute('open'), null);
    await pressRow.getByText('2 sets · 8–12 reps · 40–50 kg', { exact: true }).waitFor();
    await pullRow.getByText('1 set · 5 reps · bodyweight', { exact: true }).waitFor();
    const done = pressRow.getByRole('button', { name: 'Mark ' + press + ' done' });
    assert.equal(await done.isVisible(), false);
    await pressRow.locator('summary').press('Enter');
    await pressRow.getByRole('cell', { name: '40', exact: true }).waitFor();
    await pressRow.locator('summary').press('Enter');
    await pressRow.getByRole('cell', { name: '40', exact: true }).waitFor({ state: 'hidden' });
    await pressRow.locator('summary').click();
    assert.equal(await pressRow.locator('.workout-card-actions').getByRole('button').count(), 2);
    await done.click();
    await pressRow.waitFor({ state: 'detached' });
    assert.equal(await planTab.locator('.workout-tab-count').textContent(), '1');
    assert.equal(await workoutTab.locator('.workout-tab-count').textContent(), '1');
    await page.getByText('In progress', { exact: true }).waitFor();
    await workoutTab.click();
    await pressResult.getByText('Completed', { exact: true }).waitFor();
    assert.equal(await cardBackground(pressResult), planCardBackground);
    await planTab.click();
    await pullRow.locator('summary').click();
    await pullRow.getByRole('button', { name: 'Skip ' + pull }).click();
    await pullResult.getByText('Skipped', { exact: true }).waitFor();
    assert.equal(await cardBackground(pullResult), planCardBackground);
    assert.equal(await workoutTab.locator('.workout-tab-count').textContent(), '2');
    await planTab.click();
    await planPanel.getByText('All planned exercises are in Workout.').waitFor();
    await workoutTab.click();
    await pressResult.locator('summary').click();
    await pressResult.getByRole('link', { name: 'Edit ' + press }).click();
    assert.equal(await form.getByLabel('Duration, min').inputValue(), '45');
    assert.equal(await form.getByLabel('Workout notes').inputValue(), 'Shared workout note');
    await form.getByLabel('Duration, min').fill('30');
    await set(2).getByLabel('Reps').fill('6');
    await set(2).getByLabel('Weight, kg').fill('55');
    await form.getByRole('button', { name: new RegExp('^' + pull) }).click();
    await form.getByLabel('Exercise status').selectOption('skipped');
    await form.getByLabel('Exercise notes').fill('Ran out of time');
    await drag(editRow(press).getByRole('button', { name: 'Reorder exercise' }), editRow(pull), browser.browserType().name() === 'chromium');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.setViewportSize({ width: 1100, height: 900 });
    const list = await form.getByRole('region', { name: 'Exercises' }).boundingBox();
    const details = await form.locator('.workout-details').boundingBox();
    assert.ok(list.x + list.width <= details.x);
    await form.getByRole('button', { name: 'Save workout' }).click();
    await pressResult.locator('summary').click();
    const changed = pressResult.locator('tbody tr').nth(1);
    await changed.getByRole('cell', { name: '55', exact: true }).waitFor();
    assert.deepEqual(await changed.getByRole('cell').allTextContents(), ['8', '50', '6', '55']);
    await pullResult.locator('summary').click();
    await pullResult.getByText('Ran out of time', { exact: true }).waitFor();
    const saved = await (await page.request.get(path)).json();
    assert.equal(saved.result.status, 'partial');
    assert.equal(saved.result.duration_minutes, 30);
    assert.deepEqual(saved.details, { start_time: '18:30', duration_minutes: 30, notes: 'Shared workout note' });
    assert.deepEqual(saved.exercise_order, ids);
    assert.deepEqual(saved.plan.exercises.map(({ exercise_id, position }) => [exercise_id, position]), [[ids[0], 1], [ids[1], 2]]);
    assert.deepEqual(saved.result.exercises.map(({ exercise_id, position }) => [exercise_id, position]), [[ids[0], 1], [ids[1], 2]]);
    assert.deepEqual(saved.result.exercises[1].sets, []);
    assert.deepEqual(saved.result.exercises[0].sets[1], { reps: 6, weight_kg: 55 });
    assert.deepEqual(errors, []);
  } finally {
    await page.request.delete(path, { headers });
    for (const id of ids) await page.request.delete('/api/workouts/exercises/' + id, { headers });
  }
});

test('dragging a workout exercise near the viewport edge scrolls the list', { timeout: 60000 }, async (t) => {
  const { origin, ...contextOptions } = await startTestSite(t, { localOnly: true });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 390, height: 660 }, baseURL: origin, ...contextOptions });
  const page = await context.newPage();
  const headers = { 'X-Forma-Request': '1' };
  const day = '2099-12-10';
  const path = '/api/workouts/' + day;
  const exercises = await Promise.all(Array.from({ length: 12 }, async (_, index) => {
    const response = await page.request.post('/api/workouts/exercises', { headers, data: { name: 'Exercise ' + (index + 1) } });
    assert.ok(response.ok());
    const { id } = await response.json();
    return { exercise_id: id, sets: [{ reps: 10 }] };
  }));
  const plan = await page.request.put(path + '/plan', { headers, data: { exercises } });
  assert.ok(plan.ok());

  await page.goto('/workouts?day=' + day);
  const handle = page.getByRole('article', { name: 'Exercise 1', exact: true })
    .getByRole('button', { name: 'Reorder exercise' });
  await handle.scrollIntoViewIfNeeded();
  const start = await handle.boundingBox();
  const x = start.x + start.width / 2;
  const initialScroll = await page.evaluate(() => window.scrollY);
  await page.mouse.move(x, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, 645, { steps: 8 });
  await page.waitForFunction((initial) => window.scrollY > initial + 120 && document.querySelector('[data-sort-target]'), initialScroll);
  const saved = page.waitForResponse((response) => response.url().endsWith(path + '/order'));
  await page.mouse.up();
  assert.ok((await saved).ok());
  const updated = await (await page.request.get(path)).json();
  assert.ok(updated.plan.exercises.findIndex(({ exercise_id }) => exercise_id === exercises[0].exercise_id) > 1);
});

test('workout editor logs distance and counterweight in one session', { timeout: 60000 }, async (t) => {
  const { origin, ...contextOptions } = await startTestSite(t, { localOnly: true });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: origin, ...contextOptions });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const headers = { 'X-Forma-Request': '1' };
  const day = '2026-12-06';
  const runner = await page.request.post('/api/workouts/exercises', { headers, data: { name: 'Treadmill', format: 'distance' } });
  assert.ok(runner.ok(), await runner.text());

  await page.goto('/workouts/exercises');
  await page.getByLabel('Exercise name').fill('Assisted pull-up');
  await page.getByLabel('Measurement').selectOption('assisted');
  await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
  await page.getByText('Exercise saved.').waitFor();

  await page.goto('/workouts/edit?day=' + day);
  const form = page.getByRole('form', { name: 'Workout' });
  const add = async (label) => {
    await form.getByLabel('Exercise from catalog').selectOption({ label });
    await form.getByRole('button', { name: 'Add exercise', exact: true }).click();
  };
  await add('Treadmill');
  await form.getByLabel('Exercise status').selectOption('completed');
  await form.getByLabel('Distance, km').fill('1.7');
  await form.getByLabel('Time, sec').fill('510');
  assert.equal(await form.getByLabel('Reps', { exact: true }).count(), 0);
  await add('Assisted pull-up');
  await form.getByLabel('Exercise status').selectOption('completed');
  await form.getByLabel('Reps', { exact: true }).fill('8');
  await form.getByLabel('Assistance, kg').fill('20');
  await form.getByRole('button', { name: 'Save workout' }).click();
  await page.getByRole('article', { name: 'Treadmill' }).getByText('1.7 km · 8:30', { exact: true }).waitFor();
  await page.getByRole('article', { name: 'Assisted pull-up' }).getByText('1 set · 8 reps · 20 kg assist', { exact: true }).waitFor();
  await page.getByRole('article', { name: 'Treadmill' }).locator('summary').click();
  await page.getByRole('article', { name: 'Treadmill' }).getByText('5:00 min/km').waitFor();
  await page.getByRole('article', { name: 'Assisted pull-up' }).locator('summary').click();
  await page.getByRole('article', { name: 'Assisted pull-up' }).getByRole('cell', { name: '20', exact: true }).waitFor();
  const { plan, result } = await (await page.request.get('/api/workouts/' + day)).json();
  assert.equal(plan, null);
  assert.deepEqual(result.exercises.map(({ format, sets }) => [format, sets]), [
    ['distance', [{ distance_km: 1.7, duration_seconds: 510 }]],
    ['assisted', [{ reps: 8, assistance_kg: 20 }]],
  ]);
  assert.deepEqual(errors, []);
});

test('nutrition UI builds a recipe and logs manual, product and recipe portions', { timeout: 60000 }, async (t) => {
  const { origin, ...contextOptions } = await startTestSite(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: origin, ...contextOptions });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const tag = crypto.randomUUID().slice(0, 7);
  const productName = 'Milk ' + tag;
  const recipeName = 'Dessert ' + tag;
  const manualName = 'Manual portion ' + tag;
  const headers = { 'X-Forma-Request': '1' };
  let mealDay;
  let productId;
  let recipeId;
  let originalGoals;

  const fillMacros = async (container, values) => {
    for (const [label, value] of Object.entries(values)) {
      await container.getByLabel(label, { exact: true }).fill(String(value));
    }
  };

  try {
    await page.goto('/nutrition?day=2026-12-09');
    const primary = page.getByRole('navigation', { name: 'Main menu' });
    const sections = ['Overview', 'Nutrition', 'Workouts', 'Jobs', 'Vocabulary'];
    const links = primary.getByRole('link');
    assert.deepEqual(await links.evaluateAll((items) => items.map((item) => item.getAttribute('aria-label'))), sections);
    for (const section of sections) {
      await primary.getByRole('link', { name: section, exact: true }).locator('.material-symbol').waitFor();
    }
    const navRows = await links.evaluateAll((items) => Array.from(new Set(items.map((item) => item.offsetTop))));
    assert.equal(navRows.length, 1);
    const submenu = page.getByRole('navigation', { name: 'Nutrition — submenu' });
    assert.deepEqual(await submenu.getByRole('link').allTextContents(), ['Diary', 'Products', 'Recipes', 'Settings']);
    assert.equal(await submenu.getByRole('link', { name: 'Diary' }).getAttribute('aria-current'), 'page');
    const calendar = page.getByRole('region', { name: 'Nutrition calendar' });
    const calendarDays = calendar.locator('.calendar-day');
    const currentDay = calendar.locator('[aria-current=date]');
    const edit = page.getByRole('link', { name: 'Edit', exact: true });
    await calendarDays.last().waitFor();
    assert.deepEqual(await calendarDays.locator('strong').allTextContents(), ['7', '8', '9', '10', '11', '12', '13']);
    await edit.waitFor();
    await calendar.getByRole('button', { name: 'Previous week' }).click();
    await calendarDays.first().getByText('30', { exact: true }).waitFor();
    assert.equal(await currentDay.count(), 0);
    assert.equal(new URL(page.url()).searchParams.get('day'), '2026-12-09');
    assert.equal(await edit.getAttribute('href'), '/nutrition/edit?day=2026-12-09');

    const touch = await context.newCDPSession(page);
    const swipe = async (direction) => {
      const { x, y, width, height } = await calendar.locator('.calendar-days').boundingBox();
      const start = x + width * (direction < 0 ? 0.8 : 0.2);
      const step = direction * width * 0.2;
      const center = y + height / 2;
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start, y: center }] });
      for (let i = 1; i <= 3; i++) {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start + step * i, y: center }] });
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await swipe(-1);
    await currentDay.getByText('9', { exact: true }).waitFor();
    await swipe(1);
    await calendarDays.first().getByText('30', { exact: true }).waitFor();
    assert.equal(await currentDay.count(), 0);
    assert.equal(new URL(page.url()).searchParams.get('day'), '2026-12-09');
    await touch.detach();

    await calendar.getByRole('button', { name: /Tuesday, December 1, 2026/ }).click();
    await currentDay.getByText('1', { exact: true }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('day'), '2026-12-01');
    await calendar.getByRole('button', { name: 'Next week' }).click();
    await calendar.getByRole('button', { name: /Wednesday, December 9, 2026/ }).click();
    await currentDay.getByText('9', { exact: true }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

    await submenu.getByRole('link', { name: 'Products' }).click();
    const product = page.getByRole('form', { name: 'Product' });
    await product.getByLabel('Product name').fill(productName);
    await product.getByLabel('Unit name').fill('cup');
    await product.getByLabel('Grams per unit').fill('50');
    await fillMacros(product, { 'Calories, kcal': 46, 'Protein, g': 3.5, 'Fat, g': 1.5, 'Carbs, g': 4.7 });
    await product.getByLabel('Nutrition source').fill('Test label');
    await product.getByLabel('Nutrition verified').check();
    await product.getByRole('button', { name: 'Add product' }).click();
    await page.locator('li').getByText(productName, { exact: true }).waitFor();
    const productSummary = page.locator('.row-select').filter({ hasText: productName }).locator('.nutrient-summary');
    await productSummary.getByText('Nutrition verified', { exact: true }).waitFor();
    assert.equal(await productSummary.locator('.nutrient-summary-context').textContent(), 'Per 100 g');
    assert.deepEqual(await productSummary.locator('.nutrient-amount').allTextContents(), ['46', '4', '2', '5']);
    assert.deepEqual(await productSummary.locator('.nutrient-value .visually-hidden').allTextContents(),
      ['46 kcal', '3.5 g protein', '1.5 g fat', '4.7 g carbs']);
    productId = (await (await page.request.get('/api/nutrition/products')).json()).find(({ name }) => name === productName).id;
    await page.getByRole('button', { name: new RegExp('^' + productName) }).click();
    const selectedProduct = page.locator('.editor-rows > li').filter({ has: page.locator('.row-select[aria-pressed=true]') });
    assert.equal(await selectedProduct.locator('.row-select strong').textContent(), productName);
    assert.ok(await selectedProduct.evaluate((row) => {
      const style = getComputedStyle(row);
      return style.marginBlockStart === '0px' && style.paddingBlock === '0px' &&
        style.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
        getComputedStyle(row.querySelector('.row-select')).backgroundColor === 'rgba(0, 0, 0, 0)';
    }));
    await selectedProduct.getByRole('button', { name: 'Delete: ' + productName, exact: true }).waitFor();
    await page.getByRole('button', { name: 'New product' }).click();
    assert.equal(await product.getByLabel('Product name').inputValue(), '');

    await submenu.getByRole('link', { name: 'Recipes' }).click();
    const recipe = page.getByRole('form', { name: 'Recipe' });
    await recipe.getByLabel('Recipe name').fill(recipeName);
    await recipe.getByLabel('Cooked yield, g').fill('200');
    await recipe.getByLabel('Unit name').fill('serving');
    await recipe.getByLabel('Units in the full recipe').fill('2');
    await recipe.getByLabel('Instructions').fill('Mix and chill.');
    await recipe.getByRole('button', { name: 'Edit ingredients' }).click();
    const ingredients = page.getByRole('region', { name: 'Edit recipe ingredients' });
    const ingredient = ingredients.getByRole('form', { name: 'Ingredient' });
    const ingredientSearch = ingredient.getByLabel('Search products');
    const ingredientResult = ingredient.locator('.catalog-picker .editor-rows').getByText(productName, { exact: true });
    await ingredientSearch.fill(productName);
    await ingredientResult.waitFor();
    assert.equal(await ingredient.locator('.catalog-picker .nutrient-value').count(), 0);
    await ingredientResult.click();
    const clearIngredient = ingredient.getByRole('button', { name: 'Clear selection: ' + productName });
    await clearIngredient.waitFor();
    await ingredientSearch.waitFor({ state: 'hidden' });
    await clearIngredient.click();
    await ingredientSearch.waitFor();
    assert.equal(await ingredientSearch.inputValue(), '');
    await ingredientSearch.fill(productName);
    await ingredientResult.click();
    await ingredient.getByLabel('Measure in').selectOption('units');
    await ingredient.getByLabel('Ingredient quantity').fill('2');
    await ingredient.getByRole('button', { name: 'Save ingredient' }).click();
    const editableIngredient = ingredients.locator('.editor-rows .row-select').filter({ hasText: productName });
    await editableIngredient.locator('.nutrient-value').first().waitFor();
    assert.equal(await editableIngredient.locator('.nutrient-summary-context').textContent(), '2 cup (100 g)');
    assert.deepEqual(await editableIngredient.locator('.nutrient-amount').allTextContents(), ['46', '4', '2', '5']);
    await ingredients.getByRole('button', { name: 'Add ingredient', exact: true }).click();
    await ingredient.getByLabel('Ingredient source').selectOption('manual');
    await ingredient.getByLabel('Ingredient name').fill('Applesauce');
    await ingredient.getByLabel('Ingredient weight, g').fill('100');
    await fillMacros(ingredient, { 'Calories, kcal': 50, 'Protein, g': 0, 'Fat, g': 0, 'Carbs, g': 12.5 });
    await ingredient.getByRole('button', { name: 'Save ingredient' }).click();
    await ingredients.getByRole('button', { name: /^Applesauce/ }).click();
    assert.equal(await ingredient.getByLabel('Ingredient weight, g').inputValue(), '100');
    const backToRecipe = ingredients.getByRole('button', { name: 'Back to recipe' });
  assert.match(await backToRecipe.getAttribute('class'), /\bback-control\b/);
  await backToRecipe.click();
    await recipe.getByText('Applesauce', { exact: true }).waitFor();
    const ingredientSummary = recipe.getByRole('region', { name: 'Recipe ingredients' })
      .locator('.editor-rows .row-content').filter({ hasText: productName });
    assert.equal(await ingredientSummary.locator('.nutrient-summary-context').textContent(), '2 cup (100 g)');
    assert.deepEqual(await ingredientSummary.locator('.nutrient-amount').allTextContents(), ['46', '4', '2', '5']);
    assert.equal(await recipe.getByLabel('Recipe name').inputValue(), recipeName);
    const [createRecipe] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/api/nutrition/recipes')
        && response.request().method() === 'POST'),
      recipe.getByRole('button', { name: 'Add recipe' }).click(),
    ]);
    assert.ok(createRecipe.ok(), await createRecipe.text());
    await page.getByText(recipeName, { exact: true }).waitFor();
    const recipeSummary = page.locator('.row-select').filter({ hasText: recipeName }).locator('.nutrient-summary');
    assert.equal(await recipeSummary.locator('.nutrient-summary-context').textContent(), '200 g');
    assert.deepEqual(await recipeSummary.locator('.nutrient-amount').allTextContents(), ['96', '4', '2', '17']);
    const saved = (await (await page.request.get('/api/nutrition/recipes')).json()).find(({ name }) => name === recipeName);
    recipeId = saved.id;
    assert.equal(saved.instructions, 'Mix and chill.');
    assert.equal(saved.ingredients[0].product_id, productId);
    assert.equal(saved.ingredients[0].grams, 100);
    assert.equal(saved.ingredients[0].units, 2);
    assert.deepEqual(saved.unit, { label: 'serving', grams: 100 });
    assert.equal(saved.nutrition.calories, 96);
    await page.getByRole('button', { name: new RegExp('^' + recipeName) }).click();
    assert.equal(await recipe.getByLabel('Instructions').inputValue(), 'Mix and chill.');
    await recipe.getByLabel('Instructions').fill('Mix and refrigerate.');
    const [updated] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/api/nutrition/recipes/' + recipeId)
        && response.request().method() === 'PUT'),
      recipe.getByRole('button', { name: 'Save recipe' }).click(),
    ]);
    assert.ok(updated.ok(), await updated.text());
    assert.equal((await updated.json()).instructions, 'Mix and refrigerate.');

    await page.goto('/nutrition?day=2026-12-09');
    await page.getByRole('link', { name: 'Edit' }).click();
    mealDay = new URL(page.url()).searchParams.get('day');
    assert.equal(mealDay, '2026-12-09');
    const card = page.locator('.entry-card');
    const form = card.locator('form');
    await form.getByLabel('Meal or product name').fill(manualName);
    await form.getByLabel('Portion weight, g').fill('120');
    await fillMacros(form, { 'Calories, kcal': 100, 'Protein, g': 5, 'Fat, g': 2, 'Carbs, g': 15 });
    await form.getByRole('button', { name: 'Add food' }).click();
    await card.getByText(manualName, { exact: true }).waitFor();

    for (const [type, label] of [['product', productName], ['recipe', recipeName]]) {
      await form.locator('select[name=source]').selectOption(type);
      const search = form.getByLabel(type === 'product' ? 'Search products' : 'Search recipes');
      await search.fill(label);
      await form.locator('.catalog-picker button strong').getByText(label, { exact: true }).click();
      await form.locator('.catalog-picker-selection').getByText(label, { exact: true }).waitFor();
      await form.getByLabel('Measure in').selectOption('units');
      await form.getByLabel('Portion quantity').fill('2');
      await form.getByRole('button', { name: 'Add food' }).click();
      await card.locator('li').getByText(label, { exact: true }).waitFor();
    }

    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const mealRows = card.locator('.editor-rows');
    assert.equal(await mealRows.locator('small').count(), 0);
    await page.setViewportSize({ width: 390, height: 240 });
    assert.ok(await mealRows.evaluate((list) => {
      list.scrollTop = list.scrollHeight;
      const scrolled = list.scrollTop > 0;
      list.scrollTop = 0;
      return scrolled && getComputedStyle(list).scrollbarWidth === 'thin';
    }));
    await page.setViewportSize({ width: 1100, height: 900 });
    const list = await card.locator('.editor-list').boundingBox();
    const fields = await form.boundingBox();
    assert.ok(list.x + list.width <= fields.x && list.y === fields.y);
    const storedMeals = () => page.request.get('/api/nutrition?day=' + mealDay).then((response) => response.json());
    const savedRecipeMeal = (await storedMeals()).find(({ details }) => details.source.id === recipeId);
    await card.locator('li').getByText(recipeName, { exact: true }).click();
    assert.equal(await form.locator('select[name=source]').inputValue(), 'recipe');
    await form.locator('.catalog-picker-selection').getByText(recipeName, { exact: true }).waitFor();
    assert.equal(await form.getByLabel('Measure in').inputValue(), 'units');
    assert.equal(await form.getByLabel('Portion quantity').inputValue(), '2');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Entry unchanged.').waitFor();
    assert.deepEqual((await storedMeals()).find(({ id }) => id === savedRecipeMeal.id), savedRecipeMeal);

    await card.locator('li').getByText(recipeName, { exact: true }).click();
    await form.getByLabel('Portion quantity').fill('3');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Entry updated.').waitFor();
    const updatedRecipeMeal = (await storedMeals()).find(({ id }) => id === savedRecipeMeal.id);
    assert.deepEqual(updatedRecipeMeal.details.source, { type: 'recipe', id: recipeId });
    assert.equal(updatedRecipeMeal.details.units, 3);

    await card.locator('li').getByText(productName, { exact: true }).click();
    assert.equal(await form.locator('select[name=source]').inputValue(), 'product');
    await form.locator('.catalog-picker-selection').getByText(productName, { exact: true }).waitFor();
    assert.equal(await form.getByLabel('Portion quantity').inputValue(), '2');
    const productSearch = form.getByLabel('Search products');
    await productSearch.waitFor({ state: 'hidden' });
    assert.equal(await productSearch.isDisabled(), true);
    await form.getByRole('button', { name: 'Clear selection: ' + productName }).press('Enter');
    await productSearch.waitFor();
    await page.waitForFunction(() => document.activeElement?.matches('.catalog-picker input[type=search]'));
    assert.equal(await productSearch.inputValue(), '');
    assert.equal(await form.getByLabel('Portion quantity').isVisible(), false);
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Select an item from the catalog.').waitFor();
    await productSearch.fill(productName);
    const productResult = form.locator('.catalog-picker .editor-rows').getByRole('button', { name: new RegExp(productName) });
    await productResult.waitFor();
    await productSearch.press('Enter');
    assert.equal(await productResult.evaluate((result) => document.activeElement === result), true);
    await page.keyboard.press('Enter');
    await form.getByRole('button', { name: 'Clear selection: ' + productName }).waitFor();
    assert.equal((await storedMeals()).filter(({ details }) => details.source.id === productId).length, 1);

    await card.getByRole('button', { name: new RegExp('^' + manualName) }).click();
    assert.equal(await card.locator('.row-select[aria-pressed=true] strong').textContent(), manualName);
    assert.equal(await form.getByLabel('Portion weight, g').inputValue(), '120');
    await card.getByRole('button', { name: 'Add entry' }).click();
    assert.equal(await form.getByLabel('Portion weight, g').inputValue(), '');
    await page.getByRole('link', { name: 'Back to diary' }).click();
    assert.equal(new URL(page.url()).searchParams.get('day'), mealDay);
    await page.locator('.meal-list').getByText(manualName, { exact: true }).waitFor();
    const calorieBar = page.locator('.daily-bar[data-nutrient=calories]');
    const exactAmount = async (bar) => parseFloat((await bar.locator('.daily-track').getAttribute('title')).replaceAll(',', ''));
    const calories = await exactAmount(calorieBar);
    assert.ok(calories >= 194);
    assert.equal(await page.locator('.daily-bar').count(), 4);
    const portion = page.locator('.meal-list li').filter({ hasText: manualName });
    assert.deepEqual(await portion.locator('.nutrient-summary-context, .nutrient-value .visually-hidden').allTextContents(),
      ['120 g', '100 kcal', '5 g protein', '2 g fat', '15 g carbs']);
    assert.equal(await portion.locator('.nutrient-mark[aria-hidden=true]:visible').count(), 4);
    const icons = ['bolt', 'fitness_center', 'water_drop', 'grain'];
    assert.deepEqual(await portion.locator('.nutrient-mark').allTextContents(), icons);
    const chartIcons = page.locator('.daily-caption[data-tone=plain] .material-symbol');
    assert.deepEqual(await chartIcons.allTextContents(), icons);
    assert.ok(await chartIcons.evaluateAll(async (items) => {
      await document.fonts.load('14px "Material Symbols Rounded"');
      return items.every((item) => item.scrollWidth <= item.clientWidth + 1);
    }));
    for (const bar of await page.locator('.daily-bar').all()) {
      const actual = bar.locator('.daily-caption[data-tone=plain] .daily-actual');
      assert.equal(await actual.textContent(), Math.round(await exactAmount(bar)).toLocaleString('en'));
    }
    assert.deepEqual(await portion.locator('.nutrient-amount').allTextContents(), ['100', '5', '2', '15']);
    const fillColors = await page.locator('.daily-fill').evaluateAll((bars) => bars.map((bar) => getComputedStyle(bar).backgroundColor));
    assert.equal(new Set(fillColors).size, 4);
    assert.ok(await calorieBar.locator('.daily-fill').evaluate((bar) => getComputedStyle(bar).backgroundImage.startsWith('linear-gradient')));
    const badges = await portion.locator('.nutrient-value').evaluateAll((items) => items.map((item) => ({
      fill: getComputedStyle(item).backgroundColor,
      text: getComputedStyle(item).color,
      icon: getComputedStyle(item.querySelector('.nutrient-mark')).color,
    })));
    assert.equal(new Set(badges.map(({ fill }) => fill)).size, 4);
    assert.ok(badges.every(({ fill, text, icon }) => text === icon && fill !== text));
    originalGoals = await (await page.request.get('/api/nutrition/goals')).json();
    await submenu.getByRole('link', { name: 'Settings' }).click();
    const goals = page.getByRole('region', { name: 'Nutrition goals' });
    await goals.getByLabel('Calories, kcal').fill(String(calories + 100));
    for (const label of ['Protein, g', 'Fat, g', 'Carbs, g']) {
      await goals.getByLabel(label, { exact: true }).fill('100000');
    }
    await goals.getByRole('button', { name: 'Save goals' }).click();
    await goals.getByText('Goals saved.', { exact: true }).waitFor();
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto('/nutrition?day=' + mealDay);
    const plain = calorieBar.locator('.daily-caption[data-tone=plain]');
    const inverse = calorieBar.locator('.daily-caption[data-tone=inverse]');
    const percent = plain.locator('.daily-percent');
    const belowLabel = Math.round(100 * calories / (calories + 100)) + '%';
    await percent.filter({ hasText: belowLabel }).waitFor();
    const trackBounds = await calorieBar.locator('.daily-track').boundingBox();
    const rowBounds = await calorieBar.boundingBox();
    assert.ok(Math.abs(trackBounds.width - rowBounds.width) <= 1);
    assert.deepEqual(await plain.boundingBox(), await inverse.boundingBox());
    assert.equal(await plain.textContent(), await inverse.textContent());
    const valueBounds = await plain.locator('.daily-caption-value').boundingBox();
    const percentBounds = await percent.boundingBox();
    assert.ok(percentBounds.y >= valueBounds.y + valueBounds.height);
    assert.ok(await plain.evaluate((caption) =>
      parseFloat(getComputedStyle(caption.querySelector('.daily-percent')).fontSize) <
      parseFloat(getComputedStyle(caption.querySelector('.daily-actual')).fontSize)));
    assert.doesNotMatch(await plain.textContent(), /Calories/);
    assert.equal(await calorieBar.locator('dt').textContent(), 'Calories');
    assert.ok(await calorieBar.locator('.daily-caption').evaluateAll((layers) => {
      const [dark, light] = layers.map((layer) => getComputedStyle(layer));
      return dark.clipPath === 'none' && light.clipPath !== 'none' && dark.color !== light.color;
    }));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    assert.equal(await calorieBar.locator('.daily-marker').count(), 0);
    const filledRatio = () => calorieBar.locator('.daily-fill').evaluate((fill) =>
      fill.getBoundingClientRect().width / fill.parentElement.getBoundingClientRect().width);
    const gradientRatio = () => calorieBar.locator('.daily-fill').evaluate((fill) =>
      parseFloat(getComputedStyle(fill).backgroundSize) / 100);
    assert.ok(Math.abs(await filledRatio() - calories / (calories + 100)) < 0.01);
    assert.ok(Math.abs(await gradientRatio() - (calories + 100) / calories) < 0.01);
    await calorieBar.locator('.daily-excess').waitFor({ state: 'hidden' });
    await page.reload();
    await percent.filter({ hasText: belowLabel }).waitFor();
    const proteinBar = page.locator('.daily-bar[data-nutrient=protein_g]');
    const protein = await exactAmount(proteinBar);
    const proteinGoal = Math.round(protein / 4 * 100) / 100;
    const lowerGoal = await page.request.patch('/api/nutrition/goals', {
      headers, data: { calories: calories - 100, protein_g: proteinGoal },
    });
    assert.ok(lowerGoal.ok(), await lowerGoal.text());
    await page.reload();
    const aboveLabel = Math.round(100 * calories / (calories - 100)) + '%';
    await percent.filter({ hasText: aboveLabel }).waitFor();
    const caloriesRatio = calories / (calories - 100);
    const scale = protein / proteinGoal;
    assert.ok(Math.abs(await filledRatio() - caloriesRatio / scale) < 0.01);
    assert.ok(Math.abs(await gradientRatio() - 1 / caloriesRatio) < 0.01);
    await calorieBar.locator('.daily-excess').waitFor();
    const calorieExcess = await calorieBar.locator('.daily-excess').boundingBox();
    const proteinExcess = await proteinBar.locator('.daily-excess').boundingBox();
    assert.ok(Math.abs(calorieExcess.x - proteinExcess.x) <= 1);
    assert.ok(calorieExcess.width < proteinExcess.width);
    const excessGradient = (bar) => bar.locator('.daily-excess').evaluate((element) =>
      getComputedStyle(element).backgroundImage);
    const calorieExcessGradient = await excessGradient(calorieBar);
    assert.equal(calorieExcessGradient, 'linear-gradient(to right, rgb(165, 29, 39), rgb(224, 0, 37))');
    assert.equal(await excessGradient(proteinBar), calorieExcessGradient);
    const clearGoal = await page.request.patch('/api/nutrition/goals', { headers, data: { calories: null } });
    assert.ok(clearGoal.ok(), await clearGoal.text());
    await page.reload();
    await calorieBar.locator('.daily-track.is-unset').waitFor();
    assert.equal(await exactAmount(calorieBar), calories);
    assert.equal(await calorieBar.locator('.daily-track').evaluate((track) => getComputedStyle(track).borderTopStyle), 'dashed');
    assert.equal(await percent.textContent(), '(—)');
    assert.equal(await page.getByRole('link', { name: 'Set nutrition goals' }).getAttribute('href'), '/nutrition/settings');
    assert.deepEqual(errors, []);
  } finally {
    if (originalGoals) {
      await page.request.patch('/api/nutrition/goals', { headers, data: Object.fromEntries(
        ['calories', 'protein_g', 'fat_g', 'carbs_g'].map((key) => [key, originalGoals[key] ?? null]),
      ) });
    }
    if (mealDay) {
      const response = await page.request.get('/api/nutrition?day=' + mealDay);
      if (response.ok()) {
        for (const { id, name } of await response.json()) {
          if ([productName, recipeName, manualName].includes(name)) await page.request.delete('/api/nutrition/' + id, { headers });
        }
      }
    }
    if (recipeId) await page.request.delete('/api/nutrition/recipes/' + recipeId, { headers });
    if (productId) await page.request.delete('/api/nutrition/products/' + productId, { headers });
  }
});

test('jobs UI edits a profile and reviews vacancies on a narrow screen', { timeout: 60000 }, async (t) => {
  const { origin, ...contextOptions } = await startTestSite(t, { localOnly: true });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: origin, ...contextOptions });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(7500);
  await page.goto('/jobs');
  await page.getByRole('link', { name: 'Search profiles' }).click();
  await page.getByLabel('Profile name').fill('IT');
  await page.getByLabel('Roles to look for').fill('Desktop support');
  await page.getByLabel('CV text for the agent').fill('IT support experience');
  await page.getByLabel('CV attachment').setInputFiles({
    name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nSynthetic CV'),
  });
  await page.getByRole('button', { name: 'Save profile' }).click();
  await page.getByText('Profile saved.').waitFor();
  await page.getByRole('link', { name: 'Download current CV' }).waitFor();
  await page.reload();
  const profileRow = page.getByRole('button', { name: 'IT', exact: true });
  await profileRow.click();
  assert.equal(await profileRow.getAttribute('class'), 'row-select');
  await page.getByRole('link', { name: 'Download current CV' }).waitFor();
  assert.equal(await page.getByLabel('CV text for the agent').inputValue(), 'IT support experience');
  const [{ id }] = await (await page.request.get('/api/jobs/profiles')).json();
  const entry = {
    profile_id: id, title: 'Support technician for Windows and workshop applications', employer: 'Test AB', location: 'Stockholm',
    source_url: 'https://example.test/support', platsbanken_url: 'https://arbetsformedlingen.se/platsbanken/annonser/42',
    notes: 'Help desk experience required', posted_on: '2026-12-01',
  };
  const added = await page.request.post('/api/jobs/vacancies', {
    headers: { 'X-Forma-Request': '1' },
    data: { entries: [entry, { ...entry, title: 'Desktop technician', source_url: 'https://example.test/desktop', platsbanken_url: null }] },
  });
  assert.ok(added.ok(), await added.text());

  await page.getByRole('link', { name: 'Vacancies', exact: true }).click();
  const filters = page.getByRole('form', { name: 'Filter vacancies' });
  assert.equal(await filters.getByLabel('Sort by').isVisible(), false);
  await filters.getByText('Filters and sorting').click();
  await page.getByLabel('Sort by').selectOption('title');
  await page.waitForFunction(() => document.querySelector('.job-table tbody tr')?.textContent.includes('Desktop technician'));
  const vacancyLink = page.getByRole('link', { name: entry.title });
  const vacancyRow = vacancyLink.locator('xpath=ancestor::tr');
  await page.getByText('Any date', { exact: true }).waitFor();
  for (const width of [320, 390, 1100]) {
    await page.setViewportSize({ width, height: 844 });
    const dateField = page.getByLabel('Added since');
    assert.ok(await dateField.evaluate((input) => {
      const field = input.getBoundingClientRect();
      const label = input.closest('label').getBoundingClientRect();
      return field.right <= label.right + 1 && field.left >= label.left - 1;
    }));
    assert.equal(await vacancyRow.evaluate((row) => getComputedStyle(row).display), width < 400 ? 'grid' : 'table-row');
    assert.ok(await vacancyRow.evaluate((row) =>
      row.getBoundingClientRect().right <= row.closest('section').getBoundingClientRect().right));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await vacancyLink.hover();
  assert.equal(await vacancyLink.evaluate((link) => getComputedStyle(link).backgroundColor), 'rgba(0, 0, 0, 0)');
  await page.keyboard.press('Tab');
  await vacancyLink.focus();
  assert.ok(await vacancyLink.evaluate((link) => link.matches(':focus-visible') && getComputedStyle(link).textDecorationLine === 'underline'));
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/jobs\/vacancy\?/);
  const title = page.getByRole('heading', { name: entry.title, level: 1 });
  await title.waitFor();
  await page.getByText(entry.notes).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Open in Platsbanken' }).getAttribute('href'), entry.platsbanken_url);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.reload();
  await title.waitFor();
  const back = page.getByRole('link', { name: 'Back to vacancies' });
  assert.match(await back.getAttribute('class'), /\bback-control\b/);
  await back.click();
  await page.waitForURL(/\/jobs\?sort=title$/);
  assert.equal(await page.getByLabel('Sort by').inputValue(), 'title');
  const status = page.getByLabel('Status for ' + entry.title);
  await status.selectOption('applied');
  await page.getByText('Vacancy status updated.').waitFor();
  await page.goto('/');
  const jobs = page.getByRole('region', { name: 'Jobs', exact: true });
  const applications = jobs.locator('dl > div').filter({ hasText: 'Applications' }).locator('dd');
  await page.waitForFunction(() => document.querySelector('.overview-job-stats dd')?.textContent === '2');
  assert.equal(await applications.textContent(), '1');
  await jobs.getByRole('link', { name: 'Review vacancies' }).click();
  await page.getByRole('link', { name: 'Desktop technician' }).waitFor();
  assert.equal(await page.getByRole('link', { name: entry.title }).count(), 0);
  await page.goto('/jobs');
  await page.getByRole('link', { name: entry.title }).click();
  await page.getByLabel('Application date').fill('2025-01-01');
  await page.getByRole('button', { name: 'Save date' }).click();
  await page.getByText('Application date saved.').waitFor();
  await page.getByRole('link', { name: 'Back to vacancies' }).click();
  await page.reload();
  await status.waitFor();
  assert.equal(await status.inputValue(), 'applied');
  await filters.getByText('Filters and sorting').click();
  await page.getByLabel('Status', { exact: true }).selectOption('applied');
  await page.getByRole('link', { name: 'Desktop technician' }).waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('button', { name: 'Remove vacancy', exact: true }).click();
  await page.getByText('No vacancies match these filters.').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.deepEqual(errors, []);
});

test('mobile pages reserve their layout and support installation, theme switching and reload', { timeout: 60000 }, async (t) => {
  const { origin, ...contextOptions } = await startTestSite(t, { localOnly: true });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, baseURL: origin, ...contextOptions,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);

  const manifestResponse = await page.request.get('/manifest.webmanifest');
  assert.match(manifestResponse.headers()['content-type'], /^application\/manifest\+json/);
  const manifest = await manifestResponse.json();
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  for (const { src, sizes } of [...manifest.icons, { src: '/icons/stride-180.png', sizes: '180x180' }]) {
    const icon = await page.request.get(src);
    const png = await icon.body();
    assert.equal(icon.headers()['content-type'], 'image/png');
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), sizes);
  }

  const day = '2026-12-06';
  const headers = { 'X-Forma-Request': '1' };
  const goals = await page.request.patch('/api/nutrition/goals', {
    headers, data: { calories: 2200, protein_g: 130, fat_g: 70, carbs_g: 240 },
  });
  assert.ok(goals.ok(), await goals.text());

  async function checkLayout(path, watch, pending, complete) {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const pauseApi = async (route) => {
      if (route.request().method() === 'GET') await gate;
      await route.continue();
    };
    await page.route('**/api/**', pauseApi);
    try {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      await page.locator(pending).first().waitFor();
      const tracked = page.locator(watch);
      const before = await tracked.boundingBox();
      assert.ok(before, 'The next panel heading should be visible during loading.');
      release();
      await complete().waitFor();
      await page.locator(pending).first().waitFor({ state: 'hidden' });
      const after = await tracked.boundingBox();
      assert.ok(after && Math.abs(before.y - after.y) <= 1, path + ' shifted from ' + before.y + ' to ' + after?.y);
    } finally {
      release();
      await page.unroute('**/api/**', pauseApi);
    }
  }

  await checkLayout('/?day=' + day, '.overview-grid section:nth-child(2) h2', '[data-pending=true]', () => page.getByText('No meals logged'));
  for (const heading of ['Daily nutrition', 'Workouts']) {
    const panel = page.getByRole('region', { name: heading, exact: true }).filter({ visible: true });
    assert.ok(await panel.evaluate((section) => {
      const last = [...section.querySelectorAll('dl, p')].filter((node) => node.getClientRects().length).at(-1);
      return last && section.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom
        <= parseFloat(getComputedStyle(section).paddingBottom) + 1;
    }));
  }
  const emptyJournal = page.getByText('No agent activity yet.');
  await emptyJournal.waitFor();
  assert.ok(await emptyJournal.evaluate((message) => {
    const panel = message.closest('section');
    const bottomGap = panel.getBoundingClientRect().bottom - message.getBoundingClientRect().bottom;
    return bottomGap <= parseFloat(getComputedStyle(panel).paddingBottom) + 1;
  }), 'The empty journal should release its loading space.');
  assert.equal(await page.locator('link[rel=manifest]').getAttribute('href'), '/manifest.webmanifest');
  assert.equal(await page.locator('link[rel=apple-touch-icon]').getAttribute('href'), '/icons/stride-180.png');
  await checkLayout('/nutrition?day=' + day, '#daily-nutrition-title', '.nutrition-chart-slot[data-loading=true]', () => page.getByText('No entries yet.'));
  const calendar = await page.getByRole('region', { name: 'Nutrition calendar' }).boundingBox();
  const chart = await page.getByRole('region', { name: 'Daily nutrition' }).boundingBox();
  assert.ok(Math.abs(chart.y - calendar.y - calendar.height - 16) <= 1, 'Calendar and chart should have a single section gap.');
  for (const [path, title] of [['/nutrition/products', 'Products'], ['/nutrition/recipes', 'Recipes'],
    ['/nutrition/settings', 'Settings'], ['/workouts/exercises', 'Exercises'], ['/jobs/profiles', 'Search profiles']]) {
    await page.goto(path);
    await page.getByRole('heading', { name: title, level: 1 }).waitFor();
    await page.locator('main :is(.editor-list, .chart-panel)').first().waitFor();
    assert.ok(await page.evaluate(() => {
      const main = document.querySelector('main');
      const heading = main.querySelector('h1');
      const panel = main.querySelector('.editor-list, .chart-panel');
      const feedback = main.querySelector('.load-feedback');
      const gap = panel?.getBoundingClientRect().top - heading.getBoundingClientRect().bottom;
      return (!feedback || getComputedStyle(feedback).display === 'none') && Math.abs(gap - 12) <= 1
        && document.documentElement.scrollWidth <= window.innerWidth;
    }), path + ' should have one gap between heading and panel.');
  }

  await page.emulateMedia({ colorScheme: 'dark' });
  const theme = page.getByRole('button', { name: 'Dark theme' });
  const reload = page.getByRole('button', { name: 'Reload page' });
  await page.getByRole('button', { name: 'Dark theme', pressed: true }).waitFor();
  const root = page.locator('html');
  assert.equal(await root.evaluate((el) => getComputedStyle(el).colorScheme), 'dark');
  const darkCanvas = await root.evaluate((el) => getComputedStyle(el).backgroundColor);
  const brand = page.locator('.header-brand .brand');
  assert.equal(await brand.textContent(), '▰ Stride');
  assert.equal(await brand.evaluate((element) => element.closest('a') === null && element.tabIndex === -1), true);
  const brandBounds = await brand.boundingBox();
  const reloadBounds = await reload.boundingBox();
  const themeBounds = await theme.boundingBox();
  assert.ok(reloadBounds.x >= brandBounds.x + brandBounds.width && themeBounds.x >= reloadBounds.x + reloadBounds.width);
  assert.equal(reloadBounds.y, themeBounds.y);

  await theme.press('Enter');
  await page.getByRole('button', { name: 'Dark theme', pressed: false }).waitFor();
  assert.notEqual(await root.evaluate((el) => getComputedStyle(el).backgroundColor), darkCanvas);
  await page.goto('/nutrition?day=' + day);
  await page.getByRole('button', { name: 'Dark theme', pressed: false }).waitFor();
  await theme.click();
  const url = page.url();
  await Promise.all([page.waitForNavigation(), reload.click()]);
  assert.equal(page.url(), url);
  assert.equal(await page.evaluate(() => performance.getEntriesByType('navigation')[0].type), 'reload');
  await page.getByRole('button', { name: 'Dark theme', pressed: true }).waitFor();
  assert.equal(await root.evaluate((el) => getComputedStyle(el).backgroundColor), darkCanvas);
  assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'),
    await root.evaluate((el) => getComputedStyle(el).getPropertyValue('--color-canvas').trim()));
});

test('vocabulary manages a deck and reviews a card on mobile', { timeout: 60000 }, async (t) => {
  const { origin, ...options } = await startTestSite(t, { localOnly: true });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ baseURL: origin, viewport: { width: 390, height: 844 }, ...options });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await page.getByRole('link', { name: 'Vocabulary' }).click();
  const submenu = page.getByRole('navigation', { name: 'Vocabulary — submenu' });
  assert.deepEqual(await submenu.getByRole('link').allTextContents(), ['Review', 'Words', 'Decks']);
  await page.getByRole('link', { name: 'Create a deck' }).click();
  await page.getByRole('button', { name: 'Add deck' }).click();
  await page.getByLabel('Deck name').fill('Swedish');
  await page.getByRole('button', { name: 'Save deck' }).click();
  await page.getByText('Deck saved.').waitFor();
  await page.getByRole('button', { name: 'Add deck' }).click();
  await page.getByLabel('Deck name').fill('English');
  await page.getByRole('button', { name: 'Save deck' }).click();
  await page.getByText('Deck saved.').waitFor();
  await page.getByRole('button', { name: /Swedish/ }).click();
  await submenu.getByRole('link', { name: 'Words', exact: true }).click();
  await page.getByRole('button', { name: 'Add word' }).click();
  assert.equal(await page.getByLabel('Deck', { exact: true }).locator('option:checked').innerText(), 'Swedish');
  await page.getByLabel('Word or phrase').fill('fika');
  await page.getByLabel('Translation').fill('coffee break');
  await page.getByLabel('Examples, one per line').fill('Ska vi fika?\nVi tar en fika.');
  await page.getByRole('button', { name: 'Save word' }).click();

  await page.getByText('Word saved.').waitFor();
  await submenu.getByRole('link', { name: 'Review', exact: true }).click();
  const review = page.getByRole('region', { name: 'Review', exact: true });
  await review.getByText('1 due · 1 new · 0 learning · 0 learned').waitFor();
  await review.getByRole('button', { name: 'Review due words' }).click();
  await review.getByRole('heading', { name: 'fika' }).waitFor();
  assert.equal(await review.getByText('coffee break').isVisible(), false);
  const newProgress = review.getByRole('img', { name: 'Level 0/5 · New' });
  await newProgress.waitFor();
  assert.equal(await newProgress.locator('[data-filled="false"]').count(), 5);
  const good = review.getByRole('button', { name: 'Good', exact: true });
  assert.equal(await good.isVisible(), true);
  assert.equal(await good.isEnabled(), true);
  const card = review.locator('.vocabulary-flashcard');
  const frontBounds = await card.boundingBox();
  await review.getByRole('button', { name: 'Show answer' }).press('Enter');
  await review.getByRole('heading', { name: 'coffee break' }).waitFor();
  assert.equal(await card.getAttribute('data-revealed'), 'true');
  assert.equal((await card.boundingBox()).height, frontBounds.height);
  await review.getByText('Ska vi fika?').waitFor();
  await review.getByText('Vi tar en fika.').waitFor();
  await review.getByRole('button', { name: 'Hide answer' }).click();
  await review.getByText('coffee break').waitFor({ state: 'hidden' });
  assert.equal(await card.getAttribute('data-revealed'), 'false');
  await good.click();
  await review.getByText('0 due · 0 new · 1 learning · 0 learned').waitFor();

  await page.reload();
  await review.getByText('0 due · 0 new · 1 learning · 0 learned').waitFor();
  await submenu.getByRole('link', { name: 'Words', exact: true }).click();
  const row = page.getByRole('button', { name: /fika/ });
  const rowProgress = row.locator('.vocabulary-word-progress[aria-label="Level 2/5 · Learning"]');
  await rowProgress.waitFor();
  assert.equal(await rowProgress.locator('[data-filled="true"]').count(), 2);
  assert.equal(await rowProgress.locator('[data-filled="false"]').count(), 3);
  await row.click();
  const editor = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Edit word' }) });
  await editor.getByRole('img', { name: 'Level 2/5 · Learning' }).waitFor();
  await editor.getByText(/Next review/).waitFor();
  assert.equal(await page.getByLabel('Translation').inputValue(), 'coffee break');
  await page.getByLabel('Translation').fill('coffee and a snack');
  await page.getByRole('button', { name: 'Save word' }).click();
  await page.getByText('Word saved.').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

  await submenu.getByRole('link', { name: 'Decks', exact: true }).click();
  await page.getByRole('button', { name: /Swedish/ }).click();
  await page.getByRole('button', { name: 'Delete deck' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByText('Deck deleted.').waitFor();
  assert.equal(await page.getByRole('button', { name: /Swedish/ }).count(), 0);
  assert.equal(await page.getByRole('button', { name: /English/ }).count(), 1);
  assert.deepEqual(errors, []);
});
