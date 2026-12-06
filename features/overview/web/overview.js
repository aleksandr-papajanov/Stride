import Alpine from '@alpinejs/csp';
import { dateKey, dateObject, parseCalendarDay } from '../../../platform/calendar.mjs';
import { jsonClient } from '../../../platform/client.mjs';
import { formatNumber } from '../../nutrition/web/nutrients.js';
import { statusLabels } from '../../workouts/contract.mjs';
import { overviewSummaryPath } from '../contract.mjs';

const requestSummary = jsonClient({ path: overviewSummaryPath });
const fullDate = new Intl.DateTimeFormat('en', { dateStyle: 'full' });
const shortDate = new Intl.DateTimeFormat('en', { weekday: 'short', month: 'short', day: 'numeric' });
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
