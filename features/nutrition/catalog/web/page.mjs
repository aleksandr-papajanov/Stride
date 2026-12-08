import { readFile } from 'node:fs/promises';
import { renderTemplate } from '../../../../platform/web/assets.mjs';
import { renderBackControl } from '../../../../platform/web/components/back-control.mjs';
import { renderCatalogPicker } from '../../../../platform/web/components/catalog-picker.mjs';
import { renderEditorList, renderEditorRows } from '../../../../platform/web/components/editor-list.mjs';
import { gramsLimit, per100Limits } from '../../contract.mjs';
import { unitLabelLimit } from '../../units.mjs';
import { catalogNameLimit, productReferenceLimit, recipeInstructionsLimit } from '../contract.mjs';

const ingredientRows = {
  each: 'item in recipe.ingredients', key: 'item.key', label: 'ingredientName(item)',
  nutrients: { context: 'ingredientWeight(item)', values: 'ingredientNutrients(item)' },
};

function catalogPage({ catalog, title, formFile, listTitle, addLabel, newItem, draft, editItem, nutrients, deleteItem }) {
  return {
    path: '/nutrition/' + catalog,
    section: '/nutrition',
    inSubmenu: true,
    title,
    async renderPage() {
      const read = (file) => readFile(new URL(file, import.meta.url), 'utf8');
      const [page, form] = await Promise.all([read('catalog.html'), read(formFile)]);
      const limits = {
        gramsLimit, catalogNameLimit, productReferenceLimit, recipeInstructionsLimit, unitLabelLimit,
        caloriesPer100Limit: per100Limits.calories,
        macrosPer100Limit: per100Limits.macros,
      };
      return renderTemplate(page, {
        catalog, title,
        catalogList: renderEditorList({
          id: 'catalog-list-title', title: listTitle, loading: '!loaded && !showRetry',
          create: { label: addLabel, action: newItem, disabled: 'controlsDisabled' },
          empty: { show: 'loaded && !' + catalog + '.length', text: 'The list is empty.' },
          rows: {
            each: 'row in ' + catalog, key: 'row.id', selected: draft + '.id === row.id', disabled: 'busy',
            select: editItem + '(row)', label: 'row.name', nutrients,
            remove: { label: 'deleteLabel(row)', action: deleteItem + '(row)' },
          },
        }),
        form: renderTemplate(form, {
          ...limits,
          ingredientSummary: catalog === 'recipes' ? renderEditorRows(ingredientRows) : '',
        }),
        ingredientEditor: catalog === 'recipes' ? renderTemplate(await read('ingredient-editor.html'), {
          ...limits,
          backControl: renderBackControl('Back to recipe', { action: 'closeIngredients' }),
          ingredientList: renderEditorList({
            id: 'ingredient-list-title', title: 'Ingredients',
            create: { label: 'Add ingredient', action: 'newIngredient', disabled: 'ingredientLimitReached' },
            empty: { show: '!recipe.ingredients.length', text: 'No ingredients yet.' },
            rows: {
              ...ingredientRows, selected: 'selectedIngredient === item.key', select: 'editIngredient(item)',
              remove: { label: 'ingredientDeleteLabel(item)', action: 'removeIngredient(item.key)' },
            },
          }),
          productPicker: renderCatalogPicker(catalogNameLimit),
        }) : '',
      });
    },
  };
}

export const productsPage = catalogPage({
  catalog: 'products', title: 'Products', listTitle: 'Product list',
  draft: 'product', addLabel: 'New product', newItem: 'newProduct', editItem: 'editProduct', deleteItem: 'deleteProduct',
  formFile: 'product-form.html',
  nutrients: { context: "'Per 100 g'", values: 'nutrientLabels(row.per100)', verified: 'row.verified' },
});

export const recipesPage = catalogPage({
  catalog: 'recipes', title: 'Recipes', listTitle: 'Recipe list',
  draft: 'recipe', addLabel: 'New recipe', newItem: 'newRecipe', editItem: 'editRecipe', deleteItem: 'deleteRecipe',
  formFile: 'recipe-form.html',
  nutrients: { context: 'recipeWeight(row)', values: 'nutrientLabels(row.nutrition)' },
});
