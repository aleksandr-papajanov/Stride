import Alpine from '@alpinejs/csp';
import { confirmAction } from './components/confirm-action.js';
import { calendarWeek, dateKey, dateObject, parseCalendarDay } from '../calendar.mjs';
import { jsonClient } from '../client.mjs';

const fullDate = new Intl.DateTimeFormat('en', { dateStyle: 'full' });
const weekday = new Intl.DateTimeFormat('en', { weekday: 'short' });
const weekRange = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long', year: 'numeric' });

Alpine.data('dateView', () => ({
  client: null,
  weekKind: '',
  entries: [],
  totals: {},
  day: dateKey(new Date()),
  busy: false,
  loaded: false,
  message: '',

  init() {
    const { api, weekKind } = this.$el.dataset;
    this.client = jsonClient({ path: api });
    this.weekKind = weekKind;
    const requestedDay = new URLSearchParams(location.search).get('day');
    if (parseCalendarDay(requestedDay)) this.day = requestedDay;
    this.load();
  },

  get controlsDisabled() {
    return this.busy || !this.loaded;
  },

  get showRetry() {
    return !this.busy && !this.loaded;
  },

  get dayLabel() {
    return fullDate.format(dateObject(this.day));
  },

  get dailyEntries() {
    return this.entries.filter((entry) => entry.day === this.day);
  },

  get dailyTotals() {
    return this.totals[this.day] ?? {};
  },

  get calendarDates() {
    return calendarWeek(this.day);
  },

  get calendarLabel() {
    const dates = this.calendarDates;
    return weekRange.formatRange(dates[0], dates.at(-1));
  },

  get calendarTiles() {
    return this.calendarDates.map((date) => {
      const day = dateKey(date);
      const summary = this.totals[day]?.[this.weekKind];
      return {
        day,
        label: fullDate.format(date) + (summary?.statusLabel ? ', ' + summary.statusLabel : ''),
        weekday: weekday.format(date),
        number: date.getDate(),
        selected: day === this.day ? 'date' : null,
        hasEntries: Boolean(summary?.count),
        status: summary?.status ?? '',
      };
    });
  },

  shiftWeek(direction) {
    const date = dateObject(this.day);
    date.setDate(date.getDate() + 7 * direction);
    this.selectDay(dateKey(date));
  },

  dayHref(path) {
    return path + '?' + new URLSearchParams({ day: this.day });
  },

  selectDay(value) {
    if (this.busy || !parseCalendarDay(value)) return;
    if (this.day === value) return;
    this.entries = [];
    this.totals = {};
    this.day = value;
    const url = new URL(location.href);
    url.searchParams.set('day', value);
    history.replaceState(null, '', url);
    this.load();
  },

  selectToday() {
    this.selectDay(dateKey(new Date()));
  },

  async askDelete(entry, client) {
    if (this.controlsDisabled) return;
    await confirmAction({
      title: 'Delete entry?',
      description: entry.name,
      run: async () => {
        if (!await this.persist(() => client('/' + encodeURIComponent(entry.id), 'DELETE'), 'Entry deleted.')) {
          throw new Error(this.message);
        }
        this.$dispatch('entry-deleted', entry.id);
      },
    });
  },


  async refresh() {
    this.loaded = false;
    const dates = this.calendarDates;
    const from = dateKey(dates[0]);
    const to = dateKey(dates.at(-1));
    const { entries, totals } = await this.client('/view?' + new URLSearchParams({ from, to }));
    this.entries = entries;
    this.totals = totals;
    this.loaded = true;
  },

  async load() {
    if (this.busy) return;
    this.busy = true;
    this.message = 'Loading entries…';
    try {
      await this.refresh();
      this.message = '';
    } catch (error) {
      this.message = error.message;
    } finally {
      this.busy = false;
    }
  },

  async persist(write, success) {
    this.busy = true;
    try {
      await write();
      this.message = success;
      try {
        await this.refresh();
      } catch {
        this.message += ' Could not refresh the list.';
      }
      return true;
    } catch (error) {
      this.message = error.message;
      if (error.code === 'conflict') this.loaded = false;
      return false;
    } finally {
      this.busy = false;
    }
  },
}));
