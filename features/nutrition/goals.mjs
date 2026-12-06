import { allowMethods, featureApi, readJson } from '../../platform/api.mjs';
import { json } from '../../platform/http.mjs';
import { invalid } from '../../platform/input.mjs';
import { apiTool } from '../../platform/mcp/api-tool.mjs';
import { objectSchema } from '../../platform/mcp/schema.mjs';
import { nutritionGoalsPath as path } from './contract.mjs';
import { nutrientKeys } from './nutrients.mjs';

const maximum = 100000;
const goalValue = { anyOf: [{ type: 'number', exclusiveMinimum: 0, maximum }, { type: 'null' }] };

export function nutritionGoals(db, owner) {
  return {
    async get() {
      const row = await db.prepare('SELECT data FROM nutrition_goals WHERE owner_id = ?').bind(owner).first();
      return row ? JSON.parse(row.data) : {};
    },
    async update(changes) {
      const patch = JSON.stringify(changes);
      const row = await db.prepare(`
        INSERT INTO nutrition_goals (owner_id, data) VALUES (?, json_patch('{}', ?))
        ON CONFLICT (owner_id) DO UPDATE SET data = json_patch(nutrition_goals.data, ?)
        RETURNING data
      `).bind(owner, patch, patch).first();
      return JSON.parse(row.data);
    },
  };
}

export const goalsApi = featureApi(path)
  .all('/', allowMethods('GET', 'PATCH'))
  .get('/', async (c) => json(await c.var.db.goals.get()))
  .patch('/', async (c) => {
    const changes = await readJson(c);
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw invalid('Provide an object of nutrition goals.');
    for (const [key, value] of Object.entries(changes)) {
      if (!nutrientKeys.includes(key) || (value !== null && (!Number.isFinite(value) || value <= 0 || value > maximum))) {
        throw invalid('Each goal must be greater than zero and at most ' + maximum + ', or null to clear it.');
      }
    }
    return json(await c.var.db.goals.update(changes));
  });

export const goalsTools = [
  apiTool(path, {
    name: 'nutrition_get_goals', title: 'Get nutrition goals',
    description: 'Returns daily calorie and macro goals for the current account.',
    annotations: { readOnlyHint: true },
    inputSchema: objectSchema({}),
  }, (request) => request()),
  apiTool(path, {
    name: 'nutrition_update_goals', title: 'Update nutrition goals',
    description: 'Updates daily goals. Use kcal for calories and grams for macros. Omit a field to keep its goal or pass null to clear it.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: { ...objectSchema(Object.fromEntries(nutrientKeys.map((key) => [key, goalValue]))), required: [] },
  }, (request, changes) => request('', 'PATCH', changes)),
];
