import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { chromium } from 'playwright';
import { migrations, statements } from './migrations.mjs';

const staging = process.env.STRIDE_STAGING_URL;
const storageState = process.env.STRIDE_STAGING_STORAGE_STATE;

async function startTestSite(t) {
  if (staging || storageState) {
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
  for (const migration of migrations.slice(0, -1)) {
    await db.batch(statements(migration).map((sql) => db.prepare(sql)));
  }
  await db.prepare(
    'INSERT INTO journal_entries (owner_id, id, kind, day, name, amount, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind('local-browser-test', 'e289d6d1-1f12-4049-98ad-825e78608ab8', 'food', '2020-01-02', 'Старая тестовая запись', 42, 900).run();
  await db.batch(statements(migrations.at(-1)).map((sql) => db.prepare(sql)));
  assert.deepEqual(await db.prepare(
    'SELECT owner_id, calories, created_at FROM nutrition_entries'
  ).first(), { owner_id: 'local-browser-test', calories: 42, created_at: 900 });
  return {
    origin: (await worker.ready).origin,
    extraHTTPHeaders: { 'oai-authenticated-user-id': 'local-browser-test' },
  };
}

test('browser edits and deletes entries, and sees a meal added through MCP', { timeout: 60000 }, async (t) => {
  const { origin, ...contextOptions } = await startTestSite(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({ baseURL: origin, ...contextOptions });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  const suffix = crypto.randomUUID().slice(0, 8);
  const foodName = 'Тест MCP ' + suffix;
  const workoutName = 'Тест формы ' + suffix;
  const updatedName = 'Тест изменения ' + suffix;
  const workoutCard = page.locator('.entry-card').filter({ hasText: 'Тренировки' });
  const nameInput = workoutCard.locator('wa-input[name="name"] input');
  const durationInput = workoutCard.locator('wa-input[name="amount"] input');
  const submit = workoutCard.locator('wa-button[type="submit"]');

  await page.goto('/');
  const day = await page.locator('#date').evaluate((element) => element.value);
  const addFood = await page.request.post('/mcp', {
    data: {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'nutrition_add_meals',
        arguments: { day, batch_id: crypto.randomUUID(), entries: [{ name: foodName, amount: 350 }] },
      },
    },
  });
  assert.equal(addFood.status(), 200);
  const { result } = await addFood.json();
  assert.equal(result.isError, false);
  assert.equal(JSON.parse(result.content[0].text).added, 1);

  const getFood = await page.request.get('/api/nutrition?day=' + day);
  const food = (await getFood.json()).find((entry) => entry.name === foodName);
  assert.ok(food);
  try {
    await page.reload();
    await page.getByText(foodName, { exact: true }).waitFor();

    await nameInput.fill(workoutName);
    await durationInput.fill('20');
    const [create] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/api/workouts/batch')
        && response.request().method() === 'POST'),
      submit.click(),
    ]);
    assert.ok(create.ok(), await create.text());
    await workoutCard.getByText(workoutName, { exact: true }).waitFor();

    await workoutCard.locator('li').filter({ hasText: workoutName }).getByText('Изменить', { exact: true }).click();
    await nameInput.fill(updatedName);
    await submit.click();
    await workoutCard.getByText(updatedName, { exact: true }).waitFor();

    await workoutCard.locator('li').filter({ hasText: updatedName }).getByText('Удалить', { exact: true }).click();
    await page.locator('wa-dialog wa-button[variant="danger"]').click();
    await workoutCard.getByText(updatedName, { exact: true }).waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
  } finally {
    await page.request.delete('/api/nutrition/' + food.id, { headers: { 'X-Forma-Request': '1' } });
    const data = await (await page.request.get('/api/workouts?day=' + day)).json();
    for (const entry of data.filter(({ name }) => name === workoutName || name === updatedName)) {
      await page.request.delete('/api/workouts/' + entry.id, { headers: { 'X-Forma-Request': '1' } });
    }
  }
});
