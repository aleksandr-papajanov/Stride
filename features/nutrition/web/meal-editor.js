import Alpine from '@alpinejs/csp';
import { entryEditorState } from '../../../platform/web/date-view.js';
import { scaledNutrients, sumNutrients } from '../nutrients.mjs';
import { blankNutrients, formatNumber, nutrientsLabel, numeric, valuesOf } from './nutrients.js';

Alpine.data('mealEditor', () => {
  const base = entryEditorState();
  const init = base.init;
  const reset = base.reset;

  return Object.defineProperties(base, Object.getOwnPropertyDescriptors({
    products: [],
    recipes: [],
    sourceType: 'manual',
    sourceId: '',
    grams: '',
    nutrition: blankNutrients(),
    legacy: false,
    catalogError: '',

    init() {
      init.call(this);
      this.loadCatalog();
    },

    async loadCatalog() {
      this.catalogError = '';
      try {
        [this.products, this.recipes] = await Promise.all([
          this.editorClient('/products'), this.editorClient('/recipes'),
        ]);
      } catch {
        this.catalogError = 'Не удалось загрузить каталоги.';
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

    choiceLabel(item) {
      return item.verified ? item.name + ' · состав проверен' : item.name;
    },

    get portionLabel() {
      if (this.manual) return '';
      const selected = this.choices.find(({ id }) => id === this.sourceId);
      const weight = numeric(this.grams);
      if (!selected || !Number.isFinite(weight) || weight <= 0) return '';
      const values = this.sourceType === 'recipe' ? selected.nutrition : selected.per100;
      const baseGrams = this.sourceType === 'recipe' ? selected.yield_grams : 100;
      return nutrientsLabel(scaledNutrients(values, weight / baseGrams));
    },

    changeSource(event) {
      this.sourceType = event.target.value;
      this.sourceId = '';
      if (this.usesCatalog) this.loadCatalog();
    },

    detailsLabel(entry) {
      if (!entry.details) return this.amountLabel(entry.amount) + ' · БЖУ неизвестны';
      const { grams, nutrition } = entry.details;
      return formatNumber(grams) + ' г · ' + nutrientsLabel(nutrition);
    },

    reset() {
      reset.call(this);
      this.sourceType = 'manual';
      this.sourceId = '';
      this.grams = '';
      this.nutrition = blankNutrients();
      this.legacy = false;
    },

    edit(entry) {
      this.reset();
      this.editId = entry.id;
      this.name = entry.name;
      this.amount = entry.amount;
      this.legacy = !entry.details;
      if (entry.details) {
        this.grams = entry.details.grams;
        this.nutrition = { ...entry.details.nutrition };
      }
      this.$nextTick(() => this.$refs.nameInput.focus());
    },

    mealInput() {
      if (!this.manual) {
        if (!this.sourceId) throw new Error('Выбери позицию из каталога.');
        const grams = numeric(this.grams);
        if (!Number.isFinite(grams) || grams <= 0) throw new Error('Укажи вес порции.');
        return { grams, source: { type: this.sourceType, id: this.sourceId } };
      }
      const name = this.name.trim();
      if (!name) throw new Error('Укажи название блюда или продукта.');
      if (this.legacy && this.grams === '' && Object.values(this.nutrition).every((value) => value === '')) {
        const amount = numeric(this.amount);
        if (!Number.isFinite(amount)) throw new Error('Укажи калории.');
        return { name, amount };
      }
      const grams = numeric(this.grams);
      if (!Number.isFinite(grams) || grams <= 0) throw new Error('Укажи вес порции.');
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
        if (await this.persist(() => this.editorClient('/' + encodeURIComponent(editId), 'PUT', { ...item, day }), 'Запись обновлена.')) this.reset();
        return;
      }
      const batch = { day, batch_id: this.newId ||= crypto.randomUUID(), entries: [item] };
      if (await this.persist(() => this.editorClient('/batch', 'POST', batch), 'Запись добавлена.')) this.reset();
    },
  }));
});

Alpine.data('nutritionTotals', () => ({
  get calories() {
    return formatNumber(this.dailyTotals.food?.nutrition?.calories ?? this.dailyTotals.food?.amount ?? 0);
  },

  get weeklyMacros() {
    const days = Object.values(this.totals).map((totals) => totals.food).filter(Boolean);
    if (!days.length) return '';
    const known = days.filter(({ nutrition }) => nutrition);
    const calories = days.reduce((sum, day) => sum + (day.nutrition?.calories ?? day.amount), 0);
    if (!known.length) return 'За 7 дней: ' + formatNumber(calories) + ' ккал · БЖУ неизвестны';
    const total = { ...sumNutrients(known.map(({ nutrition }) => nutrition)), calories };
    const partial = days.some(({ nutrition }) => !nutrition || nutrition.missing_macros);
    return 'За 7 дней: ' + nutrientsLabel(total) + (partial ? ' · частичные данные' : '');
  },

  get macros() {
    const values = this.dailyTotals.food?.nutrition;
    if (!values) return this.dailyTotals.food?.count ? 'БЖУ неизвестны' : '0 г белка · 0 г жира · 0 г углеводов';
    const label = formatNumber(values.protein_g) + ' г белка · ' + formatNumber(values.fat_g) +
      ' г жира · ' + formatNumber(values.carbs_g) + ' г углеводов';
    return values.missing_macros ? label + ' · частичные данные' : label;
  },
}));
