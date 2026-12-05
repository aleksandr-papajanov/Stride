import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { chromium } from 'playwright';
import { afterFeatureCutover, beforeFeatureCutover, legacyEntries, legacyOperations, statements } from './migrations.mjs';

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
  for (const migration of beforeFeatureCutover) {
    await db.batch(statements(migration).map((sql) => db.prepare(sql)));
  }
  await db.prepare(
    'INSERT INTO ' + legacyEntries + ' (owner_id, id, kind, day, name, amount, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind('local-browser-test', 'e289d6d1-1f12-4049-98ad-825e78608ab8', 'food', '2020-01-02', 'Старая тестовая запись', 42, 900).run();
  for (const migration of afterFeatureCutover) {
    await db.batch(statements(migration).map((sql) => db.prepare(sql)));
  }
  const { results: tables } = await db.prepare('SELECT name FROM sqlite_schema WHERE name IN (?, ?, ?)')
    .bind('creation_operations', legacyEntries, legacyOperations).all();
  assert.deepEqual(tables.map(({ name }) => name), ['creation_operations']);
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

test('nutrition UI builds a recipe and logs manual, product and recipe portions', { timeout: 60000 }, async (t) => {
  const { origin, ...contextOptions } = await startTestSite(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: origin, ...contextOptions });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const tag = crypto.randomUUID().slice(0, 7);
  const productName = 'Молоко ' + tag;
  const recipeName = 'Десерт ' + tag;
  const manualName = 'Произвольная порция ' + tag;
  const headers = { 'X-Forma-Request': '1' };
  let mealDay;
  let productId;
  let recipeId;

  const fillMacros = async (container, values) => {
    for (const [label, value] of Object.entries(values)) {
      await container.getByLabel(label, { exact: true }).fill(String(value));
    }
  };

  try {
    await page.goto('/nutrition/catalog');
    const product = page.getByRole('form', { name: 'Продукт' });
    await product.getByLabel('Название продукта').fill(productName);
    await fillMacros(product, { 'Калории, ккал': 46, 'Белки, г': 3.5, 'Жиры, г': 1.5, 'Углеводы, г': 4.7 });
    await product.getByLabel('Источник состава').fill('Тестовая этикетка');
    await product.getByLabel('Состав проверен').check();
    await product.getByRole('button', { name: 'Добавить продукт' }).click();
    await page.locator('li').getByText(productName, { exact: true }).waitFor();
    productId = (await (await page.request.get('/api/nutrition/products')).json()).find(({ name }) => name === productName).id;

    const recipe = page.getByRole('form', { name: 'Рецепт' });
    await recipe.getByLabel('Название рецепта').fill(recipeName);
    await recipe.getByLabel('Вес готового блюда, г').fill('200');
    await recipe.getByLabel('Как приготовить').fill('Смешать и охладить.');
    const first = recipe.locator('fieldset.recipe-ingredient').first();
    await first.locator('select').selectOption(productId);
    await first.getByLabel('Вес ингредиента, г').fill('100');
    await recipe.getByRole('button', { name: 'Добавить ингредиент' }).click();
    const second = recipe.locator('fieldset.recipe-ingredient').nth(1);
    await second.getByLabel('Название ингредиента').fill('Яблочное пюре');
    await second.getByLabel('Вес ингредиента, г').fill('100');
    await fillMacros(second, { 'Калории, ккал': 50, 'Белки, г': 0, 'Жиры, г': 0, 'Углеводы, г': 12.5 });
    await recipe.getByRole('button', { name: 'Добавить рецепт' }).click();
    await page.getByText(recipeName, { exact: true }).waitFor();
    const saved = (await (await page.request.get('/api/nutrition/recipes')).json()).find(({ name }) => name === recipeName);
    recipeId = saved.id;
    assert.equal(saved.instructions, 'Смешать и охладить.');
    assert.equal(saved.nutrition.calories, 96);
    await page.locator('li').filter({ hasText: recipeName }).getByRole('button', { name: 'Изменить' }).click();
    assert.equal(await recipe.getByLabel('Как приготовить').inputValue(), 'Смешать и охладить.');
    await recipe.getByLabel('Как приготовить').fill('Смешать и оставить в холодильнике.');
    const [updated] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/api/nutrition/recipes/' + recipeId)
        && response.request().method() === 'PUT'),
      recipe.getByRole('button', { name: 'Сохранить рецепт' }).click(),
    ]);
    assert.ok(updated.ok(), await updated.text());
    assert.equal((await updated.json()).instructions, 'Смешать и оставить в холодильнике.');

    await page.goto('/nutrition');
    mealDay = await page.locator('#date').evaluate((element) => element.value);
    const card = page.locator('.entry-card');
    const form = card.locator('form');
    await form.getByLabel('Блюдо или продукт').fill(manualName);
    await form.getByLabel('Вес порции, г').fill('120');
    await fillMacros(form, { 'Калории, ккал': 100, 'Белки, г': 5, 'Жиры, г': 2, 'Углеводы, г': 15 });
    await form.getByRole('button', { name: 'Добавить еду' }).click();
    await card.getByText(manualName, { exact: true }).waitFor();

    for (const [type, id, label] of [['product', productId, productName], ['recipe', recipeId, recipeName]]) {
      await form.locator('select[name=source]').selectOption(type);
      await form.locator('select[name=catalog_id]').selectOption(id);
      await form.getByLabel('Вес порции, г').fill('100');
      await form.getByRole('button', { name: 'Добавить еду' }).click();
      await card.locator('li').getByText(label, { exact: true }).waitFor();
    }

    assert.equal(await page.locator('#calories').textContent(), '194');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    assert.deepEqual(errors, []);
  } finally {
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
