import { listTool } from '../../../platform/mcp/api-tool.mjs';
import { listSchema, objectSchema } from '../../../platform/mcp/schema.mjs';
import { nutritionApiPath, per100Limits } from '../contract.mjs';
import { itemTools } from '../mcp-item-tools.mjs';
import { gramsSchema, idSchema, nutrientsSchema, requiredFields, unitLabelSchema, unitsSchema } from '../mcp-schemas.mjs';
import { catalogNameLimit, productReferenceLimit, productsPath, recipeIngredientsLimit, recipeInstructionsLimit, recipesPath } from './contract.mjs';

const name = { type: 'string', minLength: 1, maxLength: catalogNameLimit };
const per100 = nutrientsSchema(per100Limits);
const product = requiredFields({
  name, per100, verified: { type: 'boolean' }, reference: { type: 'string', maxLength: productReferenceLimit },
  unit: { anyOf: [objectSchema({ label: unitLabelSchema, grams: gramsSchema }), { type: 'null' }] },
}, ['name', 'per100']);
const recipe = requiredFields({
  name, instructions: { type: 'string', maxLength: recipeInstructionsLimit }, yield_grams: gramsSchema,
  yield_units: { anyOf: [unitsSchema, { type: 'null' }] }, unit_label: unitLabelSchema,
  ingredients: {
    type: 'array', minItems: 1, maxItems: recipeIngredientsLimit, items: {
      oneOf: [
        objectSchema({ grams: gramsSchema, product_id: idSchema }),
        objectSchema({ units: unitsSchema, product_id: idSchema }),
        objectSchema({ grams: gramsSchema, name, per100 }),
      ],
    },
  },
}, ['name', 'ingredients']);

export const catalogTools = [
  [productsPath, 'nutrition_list_products', 'product', 'product', 'products', product],
  [recipesPath, 'nutrition_list_recipes', 'recipe', 'recipe', 'recipes', recipe],
].flatMap(([route, listName, key, title, plural, payload]) => {
  const path = nutritionApiPath + route;
  return [
    listTool(path, '/list', {
      name: listName, title: 'List ' + plural,
      description: 'Searches names and returns 25 catalog summaries per page. Use has_more to fetch the next page, and the get tool for full details.',
      inputSchema: listSchema({
        has_unit: { type: 'boolean' },
        ...(key === 'product' && { verified: { type: 'boolean' } }),
      }),
    }),
    ...itemTools(path, key, title, payload),
  ];
});
