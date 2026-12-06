import Alpine from '@alpinejs/csp';
import { confirmAction } from '../../../platform/web/components/confirm-action.js';
import { statusLabels } from '../contract.mjs';
import { workoutExercises } from '../progress.mjs';

function setsOf(plan, result) {
  const planned = plan?.sets ?? [];
  const actual = result?.sets ?? [];
  const weight = (set) => !set ? '—' : set.weight_kg ?? 'Body weight';
  return Array.from({ length: Math.max(planned.length, actual.length) }, (_, index) => {
    const target = planned[index];
    const logged = actual[index];
    return {
      number: index + 1,
      plannedReps: target?.reps ?? '—',
      plannedWeight: weight(target),
      actualReps: logged?.reps ?? '—',
      actualWeight: weight(logged),
      repsChanged: Boolean(logged && (!target || target.reps !== logged.reps)),
      weightChanged: Boolean(logged && (!target || target.weight_kg !== logged.weight_kg)),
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
      return {
        id: exercise_id, name, outcome,
        label: statusLabels[outcome] ?? 'Not logged',
        canMark: Boolean(plan) && !result && !wholeDaySkipped,
        plannedNotes: plan?.notes ?? '',
        actualNotes: result?.notes ?? '',
        sets: setsOf(plan, result),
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
