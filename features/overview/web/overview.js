import Alpine from '@alpinejs/csp';
import { dateKey, dateObject, parseCalendarDay } from '../../../platform/calendar.mjs';
import { jsonClient } from '../../../platform/client.mjs';
import { formatNumber } from '../../nutrition/web/nutrients.js';
import { statusLabels } from '../../workouts/contract.mjs';
import { overviewSummaryPath } from '../contract.mjs';

const requestSummary = jsonClient({ path: overviewSummaryPath });
const requestJournal = jsonClient({ path: overviewSummaryPath + '/journal' });
const fullDate = new Intl.DateTimeFormat('en', { dateStyle: 'full' });
const shortDate = new Intl.DateTimeFormat('en', { weekday: 'short', month: 'short', day: 'numeric' });
const timestamp = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });
const monthFormat = new Intl.DateTimeFormat('en', { month: 'long' });

function countLabel(count, singular, plural = singular + 's') {
  return formatNumber(count) + ' ' + (count === 1 ? singular : plural);
}

function workoutTime(phase) {
  if (!phase) return '';
  return [phase.start_time, phase.duration_minutes === null ? null : phase.duration_minutes + ' min',
    phase.exercise_count ? countLabel(phase.exercise_count, 'exercise') : null].filter(Boolean).join(' · ');
}

Alpine.data('dailyOverview', () => ({
  summary: null,
  dateLabel: '',
  failed: false,
  message: '',

  async init() {
    const selected = new URLSearchParams(location.search).get('day');
    const day = parseCalendarDay(selected) ? selected : dateKey(new Date());
    this.dateLabel = fullDate.format(dateObject(day));
    try {
      this.summary = await requestSummary('?' + new URLSearchParams({ day }));
      this.message = '';
    } catch (error) {
      this.failed = true;
      this.message = error.message;
    }
  },

  get calories() {
    return this.summary ? formatNumber(this.summary.nutrition.calories) : '—';
  },

  macro(key) {
    return this.summary ? formatNumber(this.summary.nutrition[key]) + ' g' : '—';
  },

  get protein() { return this.macro('protein_g'); },
  get fat() { return this.macro('fat_g'); },
  get carbs() { return this.macro('carbs_g'); },

  get mealCount() {
    if (!this.summary) return '—';
    const count = this.summary?.nutrition.count ?? 0;
    return count ? countLabel(count, 'entry', 'entries') : 'No meals logged';
  },

  get workoutStatus() {
    if (!this.summary) return '—';
    return statusLabels[this.summary?.workout?.status] ?? 'No workout for this day';
  },

  get plan() {
    return workoutTime(this.summary?.workout?.plan);
  },

  get result() {
    const result = this.summary?.workout?.result;
    return this.summary?.workout?.status === 'skipped' ? '' : workoutTime(result);
  },

  get nextWorkout() {
    const next = this.summary?.next_workout;
    return next ? shortDate.format(dateObject(next.day)) + ' · ' + workoutTime(next) : '';
  },

  jobCount(key) {
    return this.summary ? formatNumber(this.summary.jobs[key]) : '—';
  },

  get applicationMonth() {
    return this.summary ? monthFormat.format(dateObject(this.summary.jobs.month + '-01')) : 'this month';
  },

  get undatedApplicationsLabel() {
    const count = this.summary?.jobs.undated_applications ?? 0;
    return count ? countLabel(count, 'application without a date', 'applications without a date') + ' excluded from the monthly total.' : '';
  },
}));

Alpine.data('agentJournal', () => ({
  entries: [],
  page: 1,
  hasNext: false,
  busy: false,
  loaded: false,
  message: '',

  init() {
    this.load(1);
  },

  get empty() {
    return this.loaded && !this.entries.length;
  },

  get showPagination() {
    return this.page > 1 || this.hasNext;
  },

  get pageLabel() {
    return 'Page ' + this.page;
  },

  async load(page) {
    if (this.busy || page < 1) return;
    this.busy = true;
    this.message = 'Loading journal…';
    try {
      const { entries, has_next } = await requestJournal('?' + new URLSearchParams({ page }));
      this.entries = entries.map((entry) => {
        const date = new Date((entry.finished_at ?? entry.started_at) * 1000);
        return {
          id: entry.id, text: entry.summary ?? entry.title, pending: entry.finished_at === null,
          label: timestamp.format(date), timestamp: date.toISOString(),
        };
      });
      this.page = page;
      this.hasNext = has_next;
      this.loaded = true;
      this.message = '';
    } catch (error) {
      this.message = error.message;
    } finally {
      this.busy = false;
    }
  },
}));
