import Alpine from '@alpinejs/csp';
import { jsonClient } from '../../../platform/client.mjs';
import { nutritionApiPath } from '../contract.mjs';
import { blankNutrients, nutrientsLabel, numeric, valuesOf } from './nutrients.js';

const request = jsonClient({ path: nutritionApiPath });

function ingredient() {
  return { key: crypto.randomUUID(), product_id: '', name: '', grams: '', per100: blankNutrients() };
}

function productDraft() {
  return { id: '', name: '', per100: blankNutrients(), reference: '', verified: false };
}

function recipeDraft() {
  return { id: '', name: '', instructions: '', yield_grams: '', ingredients: [ingredient()] };
}

Alpine.data('nutritionCatalog', () => ({
  products: [],
  recipes: [],
  product: productDraft(),
  recipe: recipeDraft(),
  busy: false,
  loaded: false,
  message: '',

  init() {
    this.load();
  },

  get controlsDisabled() {
    return this.busy || !this.loaded;
  },

  get productSubmit() {
    return this.product.id ? 'Сохранить продукт' : 'Добавить продукт';
  },

  get recipeSubmit() {
    return this.recipe.id ? 'Сохранить рецепт' : 'Добавить рецепт';
  },

  async refresh() {
    [this.products, this.recipes] = await Promise.all([request('/products'), request('/recipes')]);
    this.loaded = true;
  },

  async load() {
    this.busy = true;
    try {
      await this.refresh();
      this.message = '';
    } catch (error) {
      this.message = error.message;
    } finally {
      this.busy = false;
    }
  },

  formatNutrients(values) {
    return nutrientsLabel(values);
  },

  productLabel(row) {
    return row.verified ? 'Состав подтверждён' : 'Состав не подтверждён';
  },

  recipeLabel(row) {
    return row.yield_grams + ' г · ' + nutrientsLabel(row.nutrition);
  },

  resetProduct() {
    this.product = productDraft();
  },

  resetRecipe() {
    this.recipe = recipeDraft();
  },

  editProduct(row) {
    this.product = { ...row, per100: { ...row.per100 } };
    this.$refs.productName.focus();
  },

  editRecipe(row) {
    this.recipe = {
      ...row,
      ingredients: row.ingredients.map((item) => ({
        ...ingredient(), ...item, per100: { ...item.per100 },
      })),
    };
    this.$refs.recipeName.focus();
  },

  addIngredient() {
    if (this.recipe.ingredients.length < 50) this.recipe.ingredients.push(ingredient());
  },

  removeIngredient(key) {
    if (this.recipe.ingredients.length > 1) {
      this.recipe.ingredients = this.recipe.ingredients.filter((item) => item.key !== key);
    }
  },

  productChoices(item) {
    if (!item.product_id || this.products.some(({ id }) => id === item.product_id)) return this.products;
    return [...this.products, { id: item.product_id, name: item.name + ' (сохранённый состав)' }];
  },

  async persist(write, reset, success) {
    this.busy = true;
    try {
      await write();
      reset.call(this);
      this.message = success;
      try {
        await this.refresh();
      } catch {
        this.loaded = false;
        this.message += ' Обнови список.';
      }
    } catch (error) {
      this.message = error.message;
    } finally {
      this.busy = false;
    }
  },

  async saveProduct() {
    if (this.controlsDisabled) return;
    const { id, name, reference, verified, per100 } = this.product;
    let data;
    try {
      data = { name, reference, verified, per100: valuesOf(per100) };
    } catch (error) {
      this.message = error.message;
      return;
    }
    await this.persist(() => request('/products' + (id ? '/' + id : ''), id ? 'PUT' : 'POST', data),
      this.resetProduct, 'Продукт сохранён.');
  },

  async saveRecipe() {
    if (this.controlsDisabled) return;
    const { id, name, instructions, yield_grams, ingredients } = this.recipe;
    let data;
    try {
      data = {
        name, instructions,
        ...(yield_grams === '' ? {} : { yield_grams: numeric(yield_grams) }),
        ingredients: ingredients.map(({ product_id, name, grams, per100 }) => product_id
          ? { product_id, grams: numeric(grams) }
          : { name, grams: numeric(grams), per100: valuesOf(per100) }),
      };
    } catch (error) {
      this.message = error.message;
      return;
    }
    await this.persist(() => request('/recipes' + (id ? '/' + id : ''), id ? 'PUT' : 'POST', data),
      this.resetRecipe, 'Рецепт сохранён.');
  },

  async deleteProduct(row) {
    if (this.controlsDisabled || !window.confirm('Удалить продукт «' + row.name + '»?')) return;
    await this.persist(() => request('/products/' + row.id, 'DELETE'), () => {
      if (this.product.id === row.id) this.resetProduct();
    }, 'Продукт удалён.');
  },

  async deleteRecipe(row) {
    if (this.controlsDisabled || !window.confirm('Удалить рецепт «' + row.name + '»?')) return;
    await this.persist(() => request('/recipes/' + row.id, 'DELETE'), () => {
      if (this.recipe.id === row.id) this.resetRecipe();
    }, 'Рецепт удалён.');
  },
}));
