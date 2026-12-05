import Alpine from '@alpinejs/csp';
import '@awesome.me/webawesome/dist/styles/themes/default.css';
import '@awesome.me/webawesome/dist/components/button/button.js';
import '@awesome.me/webawesome/dist/components/callout/callout.js';
import '@awesome.me/webawesome/dist/components/card/card.js';
import '@awesome.me/webawesome/dist/components/dialog/dialog.js';
import '@awesome.me/webawesome/dist/components/input/input.js';

const fullDate = new Intl.DateTimeFormat('ru', { dateStyle: 'full' });
const shortDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'numeric' });
const number = new Intl.NumberFormat('ru');

function dateKey(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

function dateObject(day) {
  return new Date(day + 'T12:00:00');
}

function sumAmounts(entries) {
  return entries.reduce((total, entry) => total + entry.amount, 0);
}

Alpine.data('journal', () => ({
  api: '',
  page: '',
  entries: [],
  day: dateKey(new Date()),
  busy: false,
  loaded: false,
  message: '',
  pendingDeletion: null,
  deleteError: '',

  init() {
    this.api = this.$el.dataset.api;
    this.page = this.$el.dataset.page;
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

  get dailyWorkouts() {
    return this.dailyEntries.filter((entry) => entry.kind === 'workout');
  },

  get calorieLabel() {
    return number.format(sumAmounts(this.dailyEntries.filter((entry) => entry.kind === 'food')));
  },

  get workoutCountLabel() {
    return number.format(this.dailyWorkouts.length);
  },

  get minutesLabel() {
    return number.format(sumAmounts(this.dailyWorkouts));
  },

  get week() {
    const kind = this.page === 'workouts' ? 'workout' : 'food';
    return Array.from({ length: 7 }, (_, index) => {
      const date = dateObject(this.day);
      date.setDate(date.getDate() - 6 + index);
      const day = dateKey(date);
      const entries = this.entries.filter((entry) => entry.day === day);
      return {
        day,
        date,
        amount: sumAmounts(entries.filter((entry) => entry.kind === kind)),
        workouts: entries.filter((entry) => entry.kind === 'workout').length,
      };
    });
  },

  get weekTiles() {
    const week = this.week;
    const max = Math.max(1, ...week.map((tile) => tile.amount));
    const unit = this.page === 'workouts' ? 'мин' : 'ккал';
    return week.map(({ day, date, amount }) => ({
      day,
      current: String(day === this.day),
      label: fullDate.format(date) + ', ' + number.format(amount) + ' ' + unit,
      height: 'height: ' + (100 * amount / max) + '%',
      shortDate: shortDate.format(date),
      amount: number.format(amount),
    }));
  },

  get weekSummary() {
    const week = this.week;
    const total = number.format(sumAmounts(week));
    const unit = this.page === 'workouts' ? ' мин тренировок' : ' ккал из еды';
    if (this.page === 'nutrition') return total + unit;
    const count = week.reduce((total, day) => total + day.workouts, 0);
    return total + unit + ' · Тренировки за 7 дней — ' + number.format(count);
  },

  selectDay(value) {
    if (this.busy || !value || !Number.isFinite(dateObject(value).getTime())) return;
    this.day = value;
    this.message = '';
  },

  changeDay(event) {
    this.selectDay(event.target.value);
    event.target.value = this.day;
  },

  selectToday() {
    this.selectDay(dateKey(new Date()));
  },

  askDelete(entry) {
    if (this.busy) return;
    this.pendingDeletion = entry;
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
    if (await this.persist('DELETE', entry.id)) {
      this.$dispatch('entry-deleted', entry.id);
      this.closeDeleteDialog();
    } else {
      this.deleteError = this.message;
    }
  },

  async request(path = '', options) {
    const response = await fetch(this.api + path, options);
    const data = await response.json().catch(() => null);
    if (!response.ok || data === null) {
      throw new Error(data?.error ?? 'Не удалось связаться с дневником. Попробуй ещё раз.');
    }
    return data;
  },

  async load() {
    if (this.busy) return;
    this.busy = true;
    this.message = 'Загружаю записи…';
    try {
      this.entries = await this.request();
      this.loaded = true;
      this.message = '';
    } catch (error) {
      this.message = error.message;
    } finally {
      this.busy = false;
    }
  },

  async persist(method, id, entry) {
    this.busy = true;
    try {
      const saved = await this.request('/' + id, {
        method,
        headers: { 'Content-Type': 'application/json', 'X-Forma-Request': '1' },
        body: entry ? JSON.stringify(entry) : undefined,
      });
      if (method === 'DELETE') {
        this.entries = this.entries.filter((item) => item.id !== id);
        this.message = 'Запись удалена.';
      } else {
        const index = this.entries.findIndex((item) => item.id === id);
        if (index === -1) this.entries.push(saved);
        else this.entries[index] = saved;
        this.message = method === 'POST' ? 'Запись добавлена.' : 'Запись обновлена.';
      }
      return true;
    } catch (error) {
      this.message = error.message;
      return false;
    } finally {
      this.busy = false;
    }
  },
}));

Alpine.data('entryEditor', () => ({
  kind: '',
  addLabel: '',
  emptyLabel: '',
  unit: '',
  editId: '',
  newId: '',
  name: '',
  amount: '',

  init() {
    const { kind, add, empty, unit } = this.$el.dataset;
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
    this.editId = entry.id;
    this.name = entry.name;
    this.amount = entry.amount;
    this.$refs.nameInput.focus();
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
    const id = this.editId || (this.newId ||= crypto.randomUUID());
    const entry = { kind: this.kind, day: this.day, name, amount: Number(this.amount) };
    if (await this.persist(this.editId ? 'PUT' : 'POST', id, entry)) this.reset();
  },
}));

Alpine.start();
