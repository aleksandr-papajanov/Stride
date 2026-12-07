import Alpine from '@alpinejs/csp';
import { jsonClient } from '../../client.mjs';

Alpine.data('catalogPicker', () => ({
  searchText: '',
  results: [],
  searchMessage: '',
  searching: false,
  searchTimer: null,
  requestId: 0,

  init() { this.$watch('pickerContext', () => this.resetSearch()); },
  destroy() { this.cancelSearch(); },

  get pickerSelectionName() { return this.pickerSelection?.name ?? ''; },
  get clearSelectionLabel() { return 'Clear selection: ' + this.pickerSelectionName; },

  cancelSearch() {
    clearTimeout(this.searchTimer);
    this.requestId += 1;
  },

  resetSearch() {
    this.cancelSearch();
    this.searchText = '';
    this.results = [];
    this.searchMessage = '';
    this.searching = false;
  },

  queueSearch(event) {
    this.cancelSearch();
    const q = event.target.value.trim();
    this.results = [];
    this.searching = Boolean(q);
    this.searchMessage = q ? 'Searching…' : '';
    if (!q) return;
    const id = this.requestId;
    const path = this.pickerPath;
    this.searchTimer = setTimeout(() => this.search(path, q, id), 180);
  },

  async search(path, q, id) {
    const request = jsonClient({ path });
    try {
      const results = await request('/search?' + new URLSearchParams({ q }));
      if (id !== this.requestId) return;
      this.results = results;
      this.searchMessage = results.length ? '' : 'No items match your search.';
    } catch (error) {
      if (id === this.requestId) this.searchMessage = error.message;
    } finally {
      if (id === this.requestId) this.searching = false;
    }
  },

  focusResult() { this.$refs.results.querySelector('button')?.focus(); },
  choose(item) {
    this.resetSearch();
    this.$dispatch('catalog-select', item);
    this.$nextTick(() => this.$refs.clear?.focus());
  },

  clearSelection() {
    this.resetSearch();
    this.$dispatch('catalog-clear');
    this.$nextTick(() => this.$refs.search?.focus());
  },
}));
