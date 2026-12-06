import Alpine from '@alpinejs/csp';
import { jsonClient } from '../../../platform/client.mjs';
import { journalApiPath, journalTimeZone } from '../contract.mjs';

const request = jsonClient({ path: journalApiPath });
const timestamp = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: journalTimeZone });
const defaultFilters = { q: '', status: '', sort: 'recent', from: '', to: '' };

Alpine.data('agentJournal', () => ({
  entries: [],
  page: 1,
  hasNext: false,
  busy: false,
  loaded: false,
  message: '',
  filters: { ...defaultFilters },
  appliedFilters: { ...defaultFilters },

  init() { this.load(1); },

  get empty() { return this.loaded && !this.entries.length; },
  get showPagination() { return this.page > 1 || this.hasNext; },
  get pageLabel() { return 'Page ' + this.page; },
  get clearDisabled() {
    return this.busy || Object.entries(defaultFilters).every(([key, value]) => this.filters[key] === value)
      && Object.entries(defaultFilters).every(([key, value]) => this.appliedFilters[key] === value);
  },
  get emptyLabel() {
    return Object.entries(defaultFilters).some(([key, value]) => this.appliedFilters[key] !== value)
      ? 'No journal entries match these filters.' : 'No agent activity yet.';
  },

  applyFilters() { this.load(1, this.filters); },

  clearFilters() {
    this.filters = { ...defaultFilters };
    this.applyFilters();
  },

  async load(page, filters = this.appliedFilters) {
    if (this.busy || page < 1) return;
    this.busy = true;
    this.message = '';
    const query = { ...filters };
    try {
      const { entries, has_next } = await request('?' + new URLSearchParams({ ...query, page }));
      this.entries = entries.map((entry) => {
        const date = new Date(entry.started_at * 1000);
        return {
          ...entry, pending: entry.finished_at === null,
          label: timestamp.format(date), timestamp: date.toISOString(),
        };
      });
      this.appliedFilters = query;
      this.page = page;
      this.hasNext = has_next;
      this.loaded = true;
    } catch (error) {
      this.message = error.message;
    } finally {
      this.busy = false;
    }
  },
}));
