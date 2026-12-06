import Alpine from '@alpinejs/csp';
import { jsonClient } from '../../../platform/client.mjs';
import { nutritionGoalsPath } from '../contract.mjs';
import { nutrientKeys } from '../nutrients.mjs';

const request = jsonClient({ path: nutritionGoalsPath });
const fields = (values) => Object.fromEntries(nutrientKeys.map((key) => [key, values[key] ?? '']));

Alpine.data('nutritionSettings', () => ({
  draft: fields({}),
  saved: {},
  busy: false,
  loaded: false,
  message: '',

  init() {
    this.load();
  },

  async load() {
    this.busy = true;
    try {
      this.saved = await request();
      this.draft = fields(this.saved);
      this.loaded = true;
      this.message = '';
    } catch (error) {
      this.message = error.message;
    } finally {
      this.busy = false;
    }
  },

  async save() {
    if (this.busy || !this.loaded) return;
    const changes = {};
    for (const key of nutrientKeys) {
      const value = this.draft[key] === '' ? null : Number(this.draft[key]);
      if (value !== (this.saved[key] ?? null)) changes[key] = value;
    }
    this.busy = true;
    try {
      this.saved = await request('', 'PATCH', changes);
      this.draft = fields(this.saved);
      this.message = 'Goals saved.';
    } catch (error) {
      this.message = error.message;
    } finally {
      this.busy = false;
    }
  },
}));
