import { apiTool } from '../../platform/mcp/api-tool.mjs';
import { datedBatchSchema, daySchema, objectSchema } from '../../platform/mcp/schema.mjs';
import { uuidPattern } from '../../platform/input.mjs';
import { mealBatchLimit, mealKind, mealNameLimit, nutritionApiPath } from './contract.mjs';

const idSchema = { type: 'string', pattern: uuidPattern };
const name = { type: 'string', minLength: 1, maxLength: mealNameLimit };
const grams = { type: 'number', exclusiveMinimum: 0, maximum: 100000 };
const metric = (maximum) => ({ type: 'number', minimum: 0, maximum });
const macros = (calories, max) => objectSchema({
  calories: metric(calories), protein_g: metric(max), fat_g: metric(max), carbs_g: metric(max),
});
const per100 = macros(1000, 100);
const nutrition = macros(20000, 100000);
const type = (...values) => ({ type: 'string', enum: values });
const readOnly = { readOnlyHint: true };
const writes = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const confirm = ' Вызови только после подтверждения пользователем.';

function schema(properties, required) {
  return { ...objectSchema(properties), ...(required ? { required } : {}) };
}

function mealOptions(kind) {
  const marker = kind ? { kind: type(kind) } : {};
  return [
    schema({
      ...marker, name, grams, nutrition, source: objectSchema({ type: type('manual') }),
    }, [...Object.keys(marker), 'name', 'grams', 'nutrition']),
    objectSchema({
      ...marker, grams, source: objectSchema({ type: type('product', 'recipe'), id: idSchema }),
    }),
  ];
}

export const mealToolEntries = mealOptions(mealKind);

const product = schema({
  name, per100, verified: { type: 'boolean' }, reference: { type: 'string', maxLength: 500 },
}, ['name', 'per100']);
const recipe = schema({
  name, instructions: { type: 'string', maxLength: 12000 }, yield_grams: grams,
  ingredients: { type: 'array', minItems: 1, maxItems: 50, items: {
    oneOf: [objectSchema({ grams, product_id: idSchema }), objectSchema({ grams, name, per100 })],
  } },
}, ['name', 'ingredients']);
const meal = { oneOf: mealOptions().map(({ properties, required }) =>
  schema({ ...properties, day: daySchema }, [...required, 'day'])) };
const byId = objectSchema({ id: idSchema });

function itemTools(path, key, title, payload, { canCreate = true } = {}) {
  const idPath = (id) => '/' + encodeURIComponent(id);
  return [
    apiTool(path, {
      name: 'nutrition_get_' + key, title: 'Получить ' + title, description: 'Возвращает подробности по ID.',
      annotations: readOnly, inputSchema: byId,
    }, (request, { id }) => request(idPath(id))),
    ...(canCreate ? [apiTool(path, {
      name: 'nutrition_add_' + key, title: 'Добавить ' + title,
      description: 'Создаёт запись. КБЖУ продукта и произвольных ингредиентов указывается на 100 г.' + confirm,
      annotations: writes, inputSchema: payload,
    }, (request, input) => request('', 'POST', input))] : []),
    apiTool(path, {
      name: 'nutrition_update_' + key, title: 'Обновить ' + title,
      description: 'Заменяет данные записи по ID.' + confirm,
      annotations: { ...writes, idempotentHint: true }, inputSchema: objectSchema({ id: idSchema, data: payload }),
    }, (request, { id, data }) => request(idPath(id), 'PUT', data)),
    apiTool(path, {
      name: 'nutrition_delete_' + key, title: 'Удалить ' + title,
      description: 'Удаляет запись по ID.' + confirm,
      annotations: { ...writes, destructiveHint: true, idempotentHint: true }, inputSchema: byId,
    }, (request, { id }) => request(idPath(id), 'DELETE')),
  ];
}

const catalogTools = [
  ['products', 'product', 'продукт', 'продукты', product],
  ['recipes', 'recipe', 'рецепт', 'рецепты', recipe],
].flatMap(([route, key, title, plural, payload]) => {
  const path = nutritionApiPath + '/' + route;
  return [
    apiTool(path, {
      name: 'nutrition_list_' + route, title: 'Показать ' + plural,
      description: 'Перечисляет записи каталога текущего пользователя.', annotations: readOnly, inputSchema: objectSchema({}),
    }, (request) => request()),
    ...itemTools(path, key, title, payload),
  ];
});

export const nutritionTools = [
  apiTool(nutritionApiPath, {
    name: 'nutrition_list_meals',
    title: 'Показать питание за день',
    description: 'Показывает вес, КБЖУ и источник записей. У старых записей могут быть только калории.',
    annotations: readOnly, inputSchema: objectSchema({ day: daySchema }),
  }, async (request, { day = '' } = {}) => ({ day, entries: await request('?' + new URLSearchParams({ day })) })),
  apiTool(nutritionApiPath, {
    name: 'nutrition_add_meals',
    title: 'Добавить записи о питании',
    description: 'Укажи вес в граммах. Для произвольной порции передай КБЖУ всей порции, для записи из каталога — его тип, ID и вес. ' +
      'Покажи пользователю дату, порции и данные КБЖУ. Отмечай оценки и уточняй недостающие данные. При повторе используй прежний batch_id.' + confirm,
    annotations: { ...writes, idempotentHint: true },
    inputSchema: datedBatchSchema({ oneOf: mealOptions() }, mealBatchLimit),
  }, async (request, input) => {
    const { day, added, replayed } = await request('/batch', 'POST', input);
    return { day, added: replayed ? 0 : added, already_saved: replayed ? input.entries.length : input.entries.length - added };
  }, ' При повторе используй тот же batch_id.'),
  ...itemTools(nutritionApiPath, 'meal', 'порцию', meal, { canCreate: false }),
  ...catalogTools,
];
