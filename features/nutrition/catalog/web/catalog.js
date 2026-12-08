import Alpine from '@alpinejs/csp';
import { confirmAction } from '../../../../platform/web/components/confirm-action.js';
import { jsonClient } from '../../../../platform/client.mjs';
import { nutritionApiPath } from '../../contract.mjs';
import { round, scaledNutrients } from '../../nutrients.mjs';
import { blankNutrients, formatNumber, nutrientLabels, numeric, portionWeightLabel, valuesOf } from '../../web/nutrients.js';
import { productsPath, recipeIngredientsLimit, recipesPath } from '../contract.mjs';

const request = jsonClient({ path: nutritionApiPath });

function ingredient() {
  return { key: crypto.randomUUID(), product_id: '', name: '', grams: '', per100: blankNutrients() };
}

function productDraft() {
  return { id: '', name: '', per100: blankNutrients(), reference: '', verified: false, unit: { label: '', grams: '' } };
}

function recipeDraft() {
  return { id: '', name: '', instructions: '', yield_grams: '', yield_units: '', unit_label: '', ingredients: [] };
}

Alpine.data('nutritionCatalog', () => ({
  catalog: '',
  products: [],
  recipes: [],
  product: productDraft(),
  recipe: recipeDraft(),
  editingIngredients: false,
  ingredientDraft: ingredient(),
  ingredientProduct: null,
  selectedIngredient: '',
  ingredientSource: 'product',
  ingredientMeasure: 'grams',
  busy: false,
  loaded: false,
  message: '',

  init() {
    this.catalog = this.$el.dataset.catalog;
    this.load();
  },

  get controlsDisabled() {
    return this.busy || !this.loaded;
  },

  get showRetry() {
    return !this.busy && !this.loaded;
  },

  get productHeading() {
    return this.product.id ? 'Edit product' : 'New product';
  },

  get recipeHeading() {
    return this.recipe.id ? 'Edit recipe' : 'New recipe';
  },

  get productSubmit() {
    return this.product.id ? 'Save product' : 'Add product';
  },

  get recipeSubmit() {
    return this.recipe.id ? 'Save recipe' : 'Add recipe';
  },

  async refresh() {
    if (this.catalog === 'recipes') {
      this.recipes = await request(recipesPath);
    } else {
      this.products = await request(productsPath);
    }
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

  nutrientLabels,

  recipeWeight(row) {
    return formatNumber(row.yield_grams) + ' g';
  },

  resetProduct() {
    this.product = productDraft();
  },

  resetRecipe() {
    this.recipe = recipeDraft();
  },

  newProduct() {
    this.resetProduct();
    this.$nextTick(() => this.$refs.productName.focus());
  },

  newRecipe() {
    this.resetRecipe();
    this.$nextTick(() => this.$refs.recipeName.focus());
  },

  deleteLabel(row) {
    return 'Delete: ' + row.name;
  },

  editProduct(row) {
    this.product = { ...productDraft(), ...row, per100: { ...row.per100 }, ...(row.unit && { unit: { ...row.unit } }) };
    this.$refs.productName.focus();
  },

  editRecipe(row) {
    this.recipe = {
      ...recipeDraft(),
      ...row,
      unit_label: row.unit?.label ?? '',
      ingredients: row.ingredients.map((item) => ({
        ...ingredient(), ...item, per100: { ...item.per100 },
      })),
    };
    this.$refs.recipeName.focus();
  },

  get manualIngredient() {
    return this.ingredientSource === 'manual';
  },

  get ingredientHeading() {
    return this.selectedIngredient ? 'Edit ingredient' : 'New ingredient';
  },

  get ingredientLimitReached() {
    return this.recipe.ingredients.length >= recipeIngredientsLimit;
  },

  get ingredientSaveDisabled() {
    return !this.selectedIngredient && this.ingredientLimitReached;
  },

  get pickerPath() { return nutritionApiPath + productsPath; },
  get pickerLabel() { return 'Search products'; },
  get pickerContext() { return this.ingredientDraft.key + ':' + this.ingredientDraft.product_id; },
  get pickerDisabled() { return this.busy; },
  get pickerSelection() {
    const { product_id, name } = this.ingredientDraft;
    if (!product_id) return null;
    return this.ingredientProduct?.id === product_id ? this.ingredientProduct : { id: product_id, name };
  },

  ingredientName(item) {
    return this.ingredientProduct?.id === item.product_id ? this.ingredientProduct.name : item.name;
  },

  ingredientWeight(item) {
    return portionWeightLabel(item);
  },

  ingredientNutrients(item) {
    return nutrientLabels(scaledNutrients(item.per100, item.grams / 100));
  },

  get ingredientUnit() {
    if (this.manualIngredient) return null;
    const { product_id, units } = this.ingredientDraft;
    const saved = this.recipe.ingredients.find(({ key }) => key === this.selectedIngredient);
    if (saved?.product_id === product_id && saved.unit && saved.units === numeric(units)) return saved.unit;
    const productUnit = this.ingredientProduct?.id === product_id ? this.ingredientProduct.unit : null;
    return productUnit ?? this.ingredientDraft.unit ?? null;
  },

  get ingredientUsesUnits() {
    return this.ingredientMeasure === 'units' && Boolean(this.ingredientUnit);
  },

  get ingredientUnitLabel() {
    return this.ingredientUnit?.label ?? '';
  },

  get ingredientConversion() {
    const count = numeric(this.ingredientDraft.units);
    return this.ingredientUsesUnits && count > 0 ? formatNumber(count * this.ingredientUnit.grams) + ' g' : '';
  },

  ingredientDeleteLabel(item) {
    return 'Remove: ' + this.ingredientName(item);
  },

  openIngredients() {
    this.newIngredient(false);
    this.editingIngredients = true;
    this.$nextTick(() => this.$refs.ingredientTitle.focus());
  },

  closeIngredients() {
    this.editingIngredients = false;
    this.message = '';
    this.$nextTick(() => this.$refs.editIngredients.focus());
  },

  newIngredient(focus = true) {
    this.selectedIngredient = '';
    this.ingredientDraft = ingredient();
    this.ingredientProduct = null;
    this.ingredientMeasure = 'grams';
    this.ingredientSource = 'product';
    this.message = '';
    if (focus) this.$nextTick(() => this.$refs.ingredientSource.focus());
  },

  editIngredient(item) {
    this.selectedIngredient = item.key;
    this.ingredientDraft = { ...item, per100: { ...item.per100 } };
    this.ingredientProduct = null;
    this.ingredientMeasure = item.units === undefined ? 'grams' : 'units';
    this.ingredientSource = item.product_id ? 'product' : 'manual';
    if (item.product_id) this.loadIngredientProduct(item);
    this.message = '';
    this.$nextTick(() => this.$refs.ingredientSource.focus());
  },

  async loadIngredientProduct({ key, product_id }) {
    const product = await request(productsPath + '/' + encodeURIComponent(product_id)).catch(() => null);
    if (this.ingredientDraft.key === key && this.ingredientDraft.product_id === product_id && !this.ingredientProduct) {
      this.ingredientProduct = product;
    }
  },

  chooseProduct(product) {
    if (this.ingredientDraft.product_id !== product.id) {
      delete this.ingredientDraft.unit;
      this.ingredientMeasure = 'grams';
    }
    this.ingredientDraft.product_id = product.id;
    this.ingredientDraft.name = product.name;
    this.ingredientDraft.per100 = { ...product.per100 };
    this.ingredientProduct = product;
  },

  clearProduct() {
    const { key, grams } = this.ingredientDraft;
    this.ingredientDraft = { ...ingredient(), key, grams };
    this.ingredientProduct = null;
    this.ingredientMeasure = 'grams';
    this.message = '';
  },

  saveIngredient() {
    if (this.ingredientSaveDisabled) return;
    const draft = { ...this.ingredientDraft, grams: numeric(this.ingredientDraft.grams) };
    if (!this.manualIngredient && !draft.product_id) {
      this.message = 'Select a product from the catalog.';
      return;
    }
    if (this.manualIngredient) {
      draft.product_id = '';
      draft.name = draft.name.trim();
      if (!draft.name) {
        this.message = 'Enter an ingredient name.';
        return;
      }
      draft.per100 = valuesOf(draft.per100);
    }
    if (this.ingredientUsesUnits) {
      draft.units = numeric(draft.units);
      draft.unit = this.ingredientUnit;
      draft.grams = round(draft.units * draft.unit.grams);
    } else {
      delete draft.units;
      delete draft.unit;
    }
    const index = this.recipe.ingredients.findIndex(({ key }) => key === this.selectedIngredient);
    if (index < 0) this.recipe.ingredients.push(draft);
    else this.recipe.ingredients.splice(index, 1, draft);
    this.selectedIngredient = draft.key;
    this.message = 'Ingredient saved to recipe draft.';
  },

  removeIngredient(key) {
    this.recipe.ingredients = this.recipe.ingredients.filter((item) => item.key !== key);
    if (this.selectedIngredient === key) this.newIngredient(false);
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
        this.message += ' Refresh the list.';
      }
    } catch (error) {
      this.message = error.message;
    } finally {
      this.busy = false;
    }
  },

  async saveProduct() {
    if (this.controlsDisabled) return;
    const { id, name, reference, verified, per100, unit } = this.product;
    let data;
    try {
      data = { name, reference, verified, per100: valuesOf(per100),
        unit: unit.label.trim() || unit.grams !== '' ? { label: unit.label, grams: numeric(unit.grams) } : null,
      };
    } catch (error) {
      this.message = error.message;
      return;
    }
    await this.persist(() => request(productsPath + (id ? '/' + id : ''), id ? 'PUT' : 'POST', data),
      this.resetProduct, 'Product saved.');
  },

  async saveRecipe() {
    if (this.controlsDisabled) return;
    const { id, name, instructions, yield_grams, yield_units, unit_label, ingredients } = this.recipe;
    let data;
    try {
      data = {
        name, instructions,
        ...(yield_grams === '' ? {} : { yield_grams: numeric(yield_grams) }),
        yield_units: yield_units === '' ? null : numeric(yield_units),
        ...(yield_units === '' ? {} : { unit_label }),
        ingredients: ingredients.map(({ product_id, name, grams, units, per100 }) => product_id
          ? { product_id, ...(units === undefined ? { grams: numeric(grams) } : { units }) }
          : { name, grams: numeric(grams), per100: valuesOf(per100) }),
      };
    } catch (error) {
      this.message = error.message;
      return;
    }
    await this.persist(() => request(recipesPath + (id ? '/' + id : ''), id ? 'PUT' : 'POST', data),
      this.resetRecipe, 'Recipe saved.');
  },

  async deleteProduct(row) {
    if (this.controlsDisabled || !await confirmAction({ title: 'Delete product?', description: row.name })) return;
    await this.persist(() => request(productsPath + '/' + row.id, 'DELETE'), () => {
      if (this.product.id === row.id) this.resetProduct();
    }, 'Product deleted.');
  },

  async deleteRecipe(row) {
    if (this.controlsDisabled || !await confirmAction({ title: 'Delete recipe?', description: row.name })) return;
    await this.persist(() => request(recipesPath + '/' + row.id, 'DELETE'), () => {
      if (this.recipe.id === row.id) this.resetRecipe();
    }, 'Recipe deleted.');
  },
}));
