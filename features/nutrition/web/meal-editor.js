import Alpine from '@alpinejs/csp';
import { jsonClient } from '../../../platform/client.mjs';
import { productsPath, recipesPath } from '../catalog/contract.mjs';
import { round, scaledNutrients } from '../nutrients.mjs';
import { blankNutrients, formatNumber, nutrientsLabel, numeric, portionWeightLabel, valuesOf } from './nutrients.js';

Alpine.data('mealEditor', () => ({
  editorClient: null,
  kind: '',
  addLabel: '',
  emptyLabel: '',
  editId: '',
  newId: '',
  name: '',

  get sectionEntries() {
    return this.dailyEntries.filter((entry) => entry.kind === this.kind);
  },

  get showEmpty() {
    return this.loaded && this.sectionEntries.length === 0;
  },

  get showCancel() {
    return Boolean(this.editId || this.newId);
  },

  get submitLabel() {
    return this.editId ? 'Save' : this.addLabel;
  },

  deleteEntry(entry) {
    this.askDelete(entry, this.editorClient);
  },

  resetDeletedEntry(event) {
    if (this.editId === event.detail) this.reset();
  },

  products: [],
  recipes: [],
  sourceType: 'manual',
  sourceId: '',
  grams: '',
  units: '',
  measure: 'grams',
  nutrition: blankNutrients(),
  catalogError: '',

  init() {
    const { api, kind, add, empty } = this.$el.dataset;
    this.editorClient = jsonClient({ path: api });
    this.kind = kind;
    this.addLabel = add;
    this.emptyLabel = empty;
    this.$watch('day', () => this.reset());
    this.loadCatalog();
  },

  async loadCatalog() {
    this.catalogError = '';
    try {
      [this.products, this.recipes] = await Promise.all([
        this.editorClient(productsPath), this.editorClient(recipesPath),
      ]);
    } catch {
      this.catalogError = 'Could not load the catalogs.';
    }
  },

  get manual() {
    return this.sourceType === 'manual';
  },

  get usesCatalog() {
    return !this.manual;
  },

  get choices() {
    return this.sourceType === 'recipe' ? this.recipes : this.products;
  },

  get selectedItem() {
    return this.usesCatalog ? this.choices.find(({ id }) => id === this.sourceId) : null;
  },

  get selectedUnit() {
    return this.selectedItem?.unit ?? null;
  },

  get usesUnits() {
    return this.measure === 'units' && Boolean(this.selectedUnit);
  },

  get selectedUnitLabel() {
    return this.selectedUnit?.label ?? '';
  },

  resetMeasure() {
    this.measure = 'grams';
    this.units = '';
  },

  get formHeading() {
    return this.editId ? 'Edit entry' : 'New entry';
  },

  get catalogHref() {
    return this.sourceType === 'recipe' ? '/nutrition/recipes' : '/nutrition/products';
  },

  get catalogLabel() {
    return this.sourceType === 'recipe' ? 'Open recipes' : 'Open products';
  },

  deleteLabel(entry) {
    return 'Delete: ' + entry.name;
  },

  newMeal() {
    this.reset();
    this.$nextTick(() => this.$refs.sourceInput.focus());
  },

  choiceLabel(item) {
    return item.verified ? item.name + ' · nutrition verified' : item.name;
  },

  get portionLabel() {
    if (this.manual) return '';
    const selected = this.selectedItem;
    const weight = this.usesUnits ? round(numeric(this.units) * this.selectedUnit.grams) : numeric(this.grams);
    if (!selected || !Number.isFinite(weight) || weight <= 0) return '';
    const values = this.sourceType === 'recipe' ? selected.nutrition : selected.per100;
    const baseGrams = this.sourceType === 'recipe' ? selected.yield_grams : 100;
    return (this.usesUnits ? formatNumber(weight) + ' g · ' : '') + nutrientsLabel(scaledNutrients(values, weight / baseGrams));
  },

  changeSource(event) {
    this.sourceType = event.target.value;
    this.sourceId = '';
    this.resetMeasure();
    if (this.usesCatalog) this.loadCatalog();
  },

  detailsLabel(entry) {
    return portionWeightLabel(entry.details) + ' · ' + nutrientsLabel(entry.details.nutrition);
  },

  reset() {
    this.editId = '';
    this.newId = '';
    this.name = '';
    this.sourceType = 'manual';
    this.sourceId = '';
    this.grams = '';
    this.resetMeasure();
    this.nutrition = blankNutrients();
  },

  edit(entry) {
    this.reset();
    this.editId = entry.id;
    this.name = entry.name;
    this.grams = entry.details.grams;
    this.nutrition = { ...entry.details.nutrition };
    this.$nextTick(() => this.$refs.nameInput.focus());
  },

  mealInput() {
    if (!this.manual) {
      if (!this.sourceId) throw new Error('Select an item from the catalog.');
      const source = { type: this.sourceType, id: this.sourceId };
      if (this.usesUnits) {
        const units = numeric(this.units);
        if (!Number.isFinite(units) || units <= 0) throw new Error('Enter the portion quantity.');
        return { units, source };
      }
      const grams = numeric(this.grams);
      if (!Number.isFinite(grams) || grams <= 0) throw new Error('Enter the portion weight.');
      return { grams, source };
    }
    const name = this.name.trim();
    if (!name) throw new Error('Enter a meal or product name.');
    const grams = numeric(this.grams);
    if (!Number.isFinite(grams) || grams <= 0) throw new Error('Enter the portion weight.');
    return { name, grams, nutrition: valuesOf(this.nutrition) };
  },

  async save() {
    if (this.controlsDisabled) return;
    let item;
    try {
      item = this.mealInput();
    } catch (error) {
      this.message = error.message;
      return;
    }

    const { day, editId } = this;
    if (editId) {
      if (await this.persist(() => this.editorClient('/' + encodeURIComponent(editId), 'PUT', { ...item, day }), 'Entry updated.')) this.reset();
      return;
    }
    const batch = { day, batch_id: this.newId ||= crypto.randomUUID(), entries: [item] };
    if (await this.persist(() => this.editorClient('/batch', 'POST', batch), 'Entry added.')) this.reset();
  },
}));
