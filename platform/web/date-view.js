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
  previewDay: null,
  previewTotals: {},
  weekBusy: false,
  weekError: '',
  swipeStart: null,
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
    return calendarWeek(this.previewDay ?? this.day);
  },

  get calendarDisabled() {
    return this.busy || this.weekBusy;
  },

  get calendarLabel() {
    const dates = this.calendarDates;
    return weekRange.formatRange(dates[0], dates.at(-1));
  },

  get calendarTiles() {
    const totals = this.previewDay ? this.previewTotals : this.totals;
    return this.calendarDates.map((date) => {
      const day = dateKey(date);
      const summary = totals[day]?.[this.weekKind];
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

  async shiftWeek(direction) {
    if (this.calendarDisabled) return;
    const dates = this.calendarDates;
    const date = direction < 0 ? dates[0] : dates.at(-1);
    date.setDate(date.getDate() + direction);
    const nextDay = dateKey(date);
    if (!parseCalendarDay(nextDay)) return;
    const nextWeek = calendarWeek(nextDay);
    this.weekError = '';
    if (nextWeek.some((tile) => dateKey(tile) === this.day)) {
      this.previewDay = null;
      this.previewTotals = {};
      return;
    }

    this.weekBusy = true;
    try {
      const { totals } = await this.requestWeek(nextWeek);
      this.previewTotals = totals;
      this.previewDay = nextDay;
    } catch (error) {
      this.weekError = error.message;
    } finally {
      this.weekBusy = false;
    }
  },

  startCalendarSwipe(event) {
    const touch = event.touches.length === 1 ? event.touches[0] : null;
    this.swipeStart = touch ? { x: touch.clientX, y: touch.clientY, id: touch.identifier } : null;
  },

  cancelCalendarSwipe() {
    this.swipeStart = null;
  },

  endCalendarSwipe(event) {
    const start = this.swipeStart;
    this.cancelCalendarSwipe();
    const touch = event.changedTouches[0];
    if (!start || touch?.identifier !== start.id) return;
    const x = touch.clientX - start.x;
    const y = touch.clientY - start.y;
    if (Math.abs(x) < 45 || Math.abs(x) < Math.abs(y) * 1.5) return;
    if (event.cancelable) event.preventDefault();
    this.shiftWeek(x < 0 ? 1 : -1);
  },

  dayHref(path) {
    return path + '?' + new URLSearchParams({ day: this.day });
  },

  selectDay(value) {
    if (this.calendarDisabled || !parseCalendarDay(value)) return;
    this.previewDay = null;
    this.previewTotals = {};
    this.weekError = '';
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


  requestWeek(dates) {
    const from = dateKey(dates[0]);
    const to = dateKey(dates.at(-1));
    return this.client('/view?' + new URLSearchParams({ from, to }));
  },

  async refresh() {
    this.loaded = false;
    const { entries, totals } = await this.requestWeek(calendarWeek(this.day));
    this.entries = entries;
    this.totals = totals;
    this.loaded = true;
  },

  async load() {
    if (this.busy) return;
    this.busy = true;
    this.message = '';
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
