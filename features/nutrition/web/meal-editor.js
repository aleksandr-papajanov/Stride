import Alpine from '@alpinejs/csp';
import { jsonClient } from '../../../platform/client.mjs';
import { productsPath, recipesPath } from '../catalog/contract.mjs';
import { nutritionApiPath } from '../contract.mjs';
import { round, scaledNutrients } from '../nutrients.mjs';
import { blankNutrients, formatNumber, nutrientsLabel, numeric, portionWeightLabel, valuesOf } from './nutrients.js';

Alpine.data('mealEditor', () => ({
  editorClient: null,
  kind: '',
  addLabel: '',
  emptyLabel: '',
  editedEntry: null,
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

  get editId() {
    return this.editedEntry?.id ?? '';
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

  sourceType: 'manual',
  sourceId: '',
  sourceItem: null,
  sourceRequest: 0,
  catalogLoading: false,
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
  },

  async loadSavedItem() {
    const requestId = ++this.sourceRequest;
    this.catalogLoading = true;
    this.catalogError = '';
    try {
      const item = await this.editorClient(this.sourcePath + '/' + encodeURIComponent(this.sourceId));
      if (requestId === this.sourceRequest) this.sourceItem = item;
    } catch (error) {
      if (requestId === this.sourceRequest) {
        this.catalogError = error.status === 404 ? 'Saved catalog item is unavailable.' : error.message;
      }
    } finally {
      if (requestId === this.sourceRequest) this.catalogLoading = false;
    }
  },

  get manual() {
    return this.sourceType === 'manual';
  },

  get usesCatalog() {
    return !this.manual;
  },

  get sourcePath() {
    return this.sourceType === 'recipe' ? recipesPath : productsPath;
  },

  get pickerPath() { return nutritionApiPath + this.sourcePath; },
  get pickerLabel() { return this.sourceType === 'recipe' ? 'Search recipes' : 'Search products'; },
  get pickerContext() { return this.sourceType + ':' + this.editId + ':' + this.sourceId; },
  get pickerDisabled() { return this.controlsDisabled; },
  get pickerSelection() {
    if (this.sourceItem) return this.sourceItem;
    return this.savedDetails ? { id: this.sourceId, name: this.editedEntry.name } : null;
  },

  get savedDetails() {
    const details = this.editedEntry?.details;
    if (details?.source?.type === this.sourceType && details.source.id === this.sourceId) return details;
    return null;
  },

  get unchangedCatalogPortion() {
    const saved = this.savedDetails;
    if (!saved) return false;
    return saved.units === undefined
      ? this.measure === 'grams' && numeric(this.grams) === saved.grams
      : this.measure === 'units' && numeric(this.units) === saved.units;
  },

  get selectedUnit() {
    const savedUnit = this.savedDetails?.unit;
    if (this.unchangedCatalogPortion && savedUnit) return savedUnit;
    return this.sourceItem?.unit ?? savedUnit ?? null;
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

  get portionLabel() {
    if (this.manual) return '';
    if (this.unchangedCatalogPortion) {
      const details = this.savedDetails;
      return portionWeightLabel(details) + ' · ' + nutrientsLabel(details.nutrition);
    }
    const selected = this.sourceItem;
    const weight = this.usesUnits ? round(numeric(this.units) * this.selectedUnit.grams) : numeric(this.grams);
    if (!selected || !Number.isFinite(weight) || weight <= 0) return '';
    const values = this.sourceType === 'recipe' ? selected.nutrition : selected.per100;
    const baseGrams = this.sourceType === 'recipe' ? selected.yield_grams : 100;
    return (this.usesUnits ? formatNumber(weight) + ' g · ' : '') + nutrientsLabel(scaledNutrients(values, weight / baseGrams));
  },

  changeSource() {
    this.sourceRequest += 1;
    this.sourceId = '';
    this.sourceItem = null;
    this.catalogLoading = false;
    this.catalogError = '';
    this.resetMeasure();
  },

  chooseCatalogItem(item) {
    if (this.sourceId !== item.id) this.resetMeasure();
    this.sourceRequest += 1;
    this.sourceId = item.id;
    this.sourceItem = item;
    this.catalogLoading = false;
    this.catalogError = '';
  },

  reset() {
    this.editedEntry = null;
    this.newId = '';
    this.name = '';
    this.sourceType = 'manual';
    this.changeSource();
    this.grams = '';
    this.nutrition = blankNutrients();
  },

  edit(entry) {
    this.reset();
    this.editedEntry = entry;
    const { grams, units, nutrition, source } = entry.details;
    this.name = entry.name;
    this.grams = grams;
    this.nutrition = { ...nutrition };
    this.sourceType = source?.type ?? 'manual';
    this.sourceId = source?.id ?? '';
    if (this.usesCatalog && this.sourceId) this.loadSavedItem();
    if (this.usesCatalog && units !== undefined) {
      this.measure = 'units';
      this.units = units;
    }
    this.$nextTick(() => (this.manual ? this.$refs.nameInput : this.$refs.sourceInput).focus());
  },

  mealInput() {
    if (!this.manual) {
      if (!this.sourceId) throw new Error('Select an item from the catalog.');
      if (!this.sourceItem) throw new Error('The saved catalog item is unavailable. Select another item or choose Manual entry.');
      if (this.measure === 'units' && !this.sourceItem.unit) {
        throw new Error('This catalog item no longer has a unit. Choose Grams to change the portion.');
      }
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
    if (this.controlsDisabled || this.catalogLoading) return;
    if (this.unchangedCatalogPortion) {
      this.reset();
      this.message = 'Entry unchanged.';
      return;
    }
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
