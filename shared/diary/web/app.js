import Alpine from '@alpinejs/csp';
import '@awesome.me/webawesome/dist/styles/themes/default.css';
import '@awesome.me/webawesome/dist/components/button/button.js';
import '@awesome.me/webawesome/dist/components/callout/callout.js';
import '@awesome.me/webawesome/dist/components/card/card.js';
import '@awesome.me/webawesome/dist/components/dialog/dialog.js';
import '@awesome.me/webawesome/dist/components/input/input.js';
import { journalClient } from '../client.mjs';

const fullDate = new Intl.DateTimeFormat('ru', { dateStyle: 'full' });
const shortDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'numeric' });
const number = new Intl.NumberFormat('ru');

function dateKey(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return [String(date.getFullYear()).padStart(4, '0'), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

function dateObject(day) {
  return new Date(day + 'T12:00:00');
}

function weekDates(day) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = dateObject(day);
    date.setDate(date.getDate() - 6 + index);
    return date;
  }).filter((date) => date.getFullYear() >= 0);
}

Alpine.data('journal', () => ({
  client: null,
  weekKind: '',
  weekUnit: '',
  weekLabel: '',
  weekCountKind: '',
  weekCountLabel: '',
  entries: [],
  totals: {},
  day: dateKey(new Date()),
  busy: false,
  loaded: false,
  message: '',
  pendingDeletion: null,
  deleteError: '',

  init() {
    const { api, weekKind, weekUnit, weekLabel, weekCountKind, weekCountLabel } = this.$el.dataset;
    this.client = journalClient({ path: api });
    this.weekKind = weekKind;
    this.weekUnit = weekUnit;
    this.weekLabel = weekLabel;
    this.weekCountKind = weekCountKind;
    this.weekCountLabel = weekCountLabel;
    this.load();
  },

  get controlsDisabled() {
    return this.busy || !this.loaded;
  },

  get showRetry() {
    return !this.busy && !this.loaded;
  },

  get deleteName() {
    return this.pendingDeletion?.name ?? '';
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

  get week() {
    return weekDates(this.day).map((date) => {
      const day = dateKey(date);
      return {
        day,
        date,
        amount: this.totals[day]?.[this.weekKind]?.amount ?? 0,
        count: this.totals[day]?.[this.weekCountKind]?.count ?? 0,
      };
    });
  },

  get weekTiles() {
    const week = this.week;
    const max = Math.max(1, ...week.map((tile) => tile.amount));
    return week.map(({ day, date, amount }) => ({
      day,
      current: String(day === this.day),
      label: fullDate.format(date) + ', ' + number.format(amount) + ' ' + this.weekUnit,
      height: 'height: ' + (100 * amount / max) + '%',
      shortDate: shortDate.format(date),
      amount: number.format(amount),
    }));
  },

  get weekSummary() {
    const week = this.week;
    const total = number.format(week.reduce((sum, day) => sum + day.amount, 0));
    const summary = total + ' ' + this.weekLabel;
    if (!this.weekCountKind) return summary;
    const count = week.reduce((sum, day) => sum + day.count, 0);
    return summary + ' · ' + this.weekCountLabel + ' — ' + number.format(count);
  },

  selectDay(value) {
    const date = dateObject(value);
    if (this.busy || !Number.isFinite(date.getTime()) || dateKey(date) !== value) return;
    if (this.day === value) return;
    this.entries = [];
    this.totals = {};
    this.day = value;
    this.load();
  },

  changeDay(event) {
    this.selectDay(event.target.value);
    event.target.value = this.day;
  },

  selectToday() {
    this.selectDay(dateKey(new Date()));
  },

  askDelete(entry, client) {
    if (this.controlsDisabled) return;
    this.pendingDeletion = { id: entry.id, name: entry.name, client };
    this.deleteError = '';
    this.$refs.deleteDialog.open = true;
  },

  closeDeleteDialog() {
    this.$refs.deleteDialog.open = false;
  },

  guardDeleteDialog(event) {
    if (this.busy) event.preventDefault();
  },

  clearDeletion() {
    this.pendingDeletion = null;
    this.deleteError = '';
  },

  async confirmDelete() {
    const entry = this.pendingDeletion;
    if (!entry || this.busy) return;
    this.deleteError = '';
    if (await this.persist(() => entry.client.remove(entry.id), 'Запись удалена.')) {
      this.$dispatch('entry-deleted', entry.id);
      this.closeDeleteDialog();
    } else {
      this.deleteError = this.message;
    }
  },

  async refresh() {
    this.loaded = false;
    const [start] = weekDates(this.day);
    const { entries, totals } = await this.client.view(dateKey(start), this.day);
    this.entries = entries;
    this.totals = totals;
    this.loaded = true;
  },

  async load() {
    if (this.busy) return;
    this.busy = true;
    this.message = 'Загружаю записи…';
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
        this.message += ' Не удалось обновить список.';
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

Alpine.data('entryTotals', () => ({
  kind: '',

  init() {
    this.kind = this.$el.dataset.kind;
  },

  get totalAmount() {
    return number.format(this.dailyTotals[this.kind]?.amount ?? 0);
  },

  get totalCount() {
    return number.format(this.dailyTotals[this.kind]?.count ?? 0);
  },
}));

Alpine.data('entryEditor', () => ({
  editorClient: null,
  kind: '',
  addLabel: '',
  emptyLabel: '',
  unit: '',
  editId: '',
  newId: '',
  name: '',
  amount: '',

  init() {
    const { api, kind, add, empty, unit } = this.$el.dataset;
    this.editorClient = journalClient({ path: api });
    this.kind = kind;
    this.addLabel = add;
    this.emptyLabel = empty;
    this.unit = unit;
    this.$watch('day', () => this.reset());
  },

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
    return this.editId ? 'Сохранить' : this.addLabel;
  },

  amountLabel(amount) {
    return number.format(amount) + ' ' + this.unit;
  },

  reset() {
    this.editId = '';
    this.newId = '';
    this.name = '';
    this.amount = '';
  },

  edit(entry) {
    this.newId = '';
    this.editId = entry.id;
    this.name = entry.name;
    this.amount = entry.amount;
    this.$refs.nameInput.focus();
  },

  deleteEntry(entry) {
    this.askDelete(entry, this.editorClient);
  },

  resetDeletedEntry(event) {
    if (this.editId === event.detail) this.reset();
  },

  async save() {
    if (this.controlsDisabled) return;
    const name = this.name.trim();
    if (!name) {
      this.message = 'Введите название.';
      this.$refs.nameInput.focus();
      return;
    }
    const item = { kind: this.kind, name, amount: Number(this.amount) };
    const { day, editId } = this;
    if (editId) {
      if (await this.persist(() => this.editorClient.update(editId, { ...item, day }), 'Запись обновлена.')) this.reset();
      return;
    }
    const batch = { day, batch_id: this.newId ||= crypto.randomUUID(), entries: [item] };
    if (await this.persist(() => this.editorClient.createEntries(batch), 'Запись добавлена.')) this.reset();
  },
}));
