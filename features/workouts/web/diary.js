import Alpine from '@alpinejs/csp';
import { confirmAction } from '../../../platform/web/components/confirm-action.js';
import { exerciseMetrics, statusLabels } from '../contract.mjs';
import { workoutExercises } from '../progress.mjs';
import { metricValue, paceLabel } from './metrics.js';

function setsOf(plan, result, plannedFields, actualFields) {
  const planned = plan?.sets ?? [];
  const actual = result?.sets ?? [];
  return Array.from({ length: Math.max(planned.length, actual.length) }, (_, index) => {
    const target = planned[index];
    const logged = actual[index];
    const cell = (set, key) => ({ key, value: metricValue(set, key), pace: key === 'duration_seconds' ? paceLabel(set) : '' });
    return {
      number: index + 1,
      planned: plannedFields.map(({ key }) => cell(target, key)),
      actual: actualFields.map(({ key }) => ({
        ...cell(logged, key), changed: Boolean(logged && (!target || target[key] !== logged[key])),
      })),
    };
  });
}

Alpine.data('workoutDiary', () => ({
  get workout() {
    return this.dailyEntries[0] ?? null;
  },

  get statusLabel() {
    return this.workout ? statusLabels[this.workout.result?.status ?? 'planned'] : 'No workout for this day';
  },

  get planAction() {
    return this.workout?.plan ? 'Edit plan' : 'Plan workout';
  },

  get resultAction() {
    return this.workout ? 'Workout details' : 'Log workout';
  },

  get planMeta() {
    return this.timing('Planned', this.workout?.plan);
  },

  get resultMeta() {
    return this.timing('Actual', this.workout?.result);
  },

  get planNotes() {
    return this.workout?.plan?.notes ?? '';
  },

  get resultNotes() {
    return this.workout?.result?.notes ?? '';
  },

  timing(label, phase) {
    const time = [phase?.start_time, phase?.duration_minutes ? phase.duration_minutes + ' min' : null].filter(Boolean);
    return time.length ? label + ': ' + time.join(' · ') : '';
  },

  editHref(part, exercise) {
    return '/workouts/edit?' + new URLSearchParams({
      day: this.day, part, ...(exercise && { exercise }),
    });
  },

  get exerciseRows() {
    if (!this.workout) return [];
    const wholeDaySkipped = this.workout.result?.status === 'skipped';
    return workoutExercises(this.workout).map(({ exercise_id, name, plan, result }) => {
      const outcome = result?.outcome ?? (wholeDaySkipped ? 'skipped' : 'pending');
      const plannedFields = exerciseMetrics((plan ?? result)?.format);
      const actualFields = exerciseMetrics((result ?? plan)?.format);
      return {
        id: exercise_id, name, outcome,
        label: statusLabels[outcome] ?? 'Not logged',
        canMark: Boolean(plan) && !result && !wholeDaySkipped,
        plannedNotes: plan?.notes ?? '',
        actualNotes: result?.notes ?? '',
        plannedFields, actualFields,
        sets: setsOf(plan, result, plannedFields, actualFields),
        href: this.editHref('result', exercise_id),
        doneLabel: 'Mark ' + name + ' done',
        skipLabel: 'Skip ' + name,
        editLabel: 'Edit actual sets for ' + name,
      };
    });
  },

  async mark(row, outcome) {
    if (this.controlsDisabled || !row.canMark) return;
    await this.persist(() => this.client('/' + this.day + '/result/exercises/' + encodeURIComponent(row.id), 'PATCH', { outcome }),
      row.name + (outcome === 'completed' ? ' marked done.' : ' skipped.'));
  },

  async deleteWorkout() {
    if (!await confirmAction({ title: 'Delete workout day?', description: 'The plan and recorded result will be deleted.' })) return;
    await this.persist(() => this.client('/' + this.day, 'DELETE'), 'Workout day deleted.');
  },
}));
