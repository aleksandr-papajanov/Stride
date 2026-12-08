import Alpine from '@alpinejs/csp';
import { confirmAction } from '../../../platform/web/components/confirm-action.js';
import { nudgeListRow, startListDrag } from '../../../platform/web/components/reorder.js';
import { exerciseMetrics, statusLabels } from '../contract.mjs';
import { reorderExercises } from '../progress.mjs';
import { exerciseSummary, metricValue, paceLabel } from './metrics.js';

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
        ...cell(logged, key), changed: Boolean(plan && logged && (!target || target[key] !== logged[key])),
      })),
    };
  });
}

Alpine.data('workoutDiary', () => ({
  phase: '',

  init() {
    const phase = new URLSearchParams(location.search).get('phase');
    if (phase === 'plan' || phase === 'result') this.phase = phase;
  },

  get workout() {
    return this.dailyEntries[0] ?? null;
  },

  get activePhase() {
    return this.phase || (this.workout?.result && !this.pendingExercises.length ? 'result' : 'plan');
  },

  selectPhase(phase) {
    this.phase = phase;
    const url = new URL(location.href);
    url.searchParams.set('phase', phase);
    history.replaceState(null, '', url);
  },

  focusPhase(phase) {
    this.selectPhase(phase);
    this.$root.querySelector('#workout-tab-' + phase)?.focus();
  },

  togglePhase() {
    this.focusPhase(this.activePhase === 'plan' ? 'result' : 'plan');
  },

  get statusLabel() {
    return this.workout ? statusLabels[this.workout.result?.status ?? 'planned'] : 'No workout for this day';
  },

  get editAction() {
    return this.workout ? 'Edit workout' : 'Add workout';
  },

  get timing() {
    const { start_time, duration_minutes } = this.workout?.details ?? {};
    return [start_time, duration_minutes ? duration_minutes + ' min' : null].filter(Boolean).join(' · ');
  },

  get workoutNotes() {
    return this.workout?.details?.notes ?? '';
  },

  editHref(exercise) {
    return '/workouts/edit?' + new URLSearchParams({
      day: this.day, ...(exercise && { exercise }),
    });
  },

  get pendingExercises() {
    const recorded = new Set((this.workout?.result?.exercises ?? []).map(({ exercise_id }) => exercise_id));
    return (this.workout?.plan?.exercises ?? []).filter(({ exercise_id }) => !recorded.has(exercise_id));
  },

  get planRows() {
    return this.pendingExercises.map((plan) => this.exerciseRow(plan, null));
  },

  get resultCount() {
    return this.workout?.result?.exercises.length ?? 0;
  },

  get resultRows() {
    const planned = new Map((this.workout?.plan?.exercises ?? []).map((exercise) => [exercise.exercise_id, exercise]));
    return (this.workout?.result?.exercises ?? []).map((result) => this.exerciseRow(planned.get(result.exercise_id), result));
  },

  get planEmpty() {
    if (!this.workout?.plan) return 'No plan for this day.';
    return this.workout.plan.exercises.length ? 'All planned exercises are in Workout.' : 'No exercises in this plan.';
  },

  get resultEmpty() {
    return this.workout?.result?.status === 'skipped' ? 'Workout skipped.' : 'No exercises recorded yet.';
  },

  exerciseRow(plan, result) {
    const { exercise_id, name, sets, format } = result ?? plan;
    const outcome = result?.outcome ?? '';
    const plannedFields = plan ? exerciseMetrics(plan.format) : [];
    const actualFields = result && sets.length ? exerciseMetrics(result.format) : [];
    return {
      id: exercise_id, cardKey: this.day + ':' + exercise_id, name,
      summary: exerciseSummary(sets, format),
      label: statusLabels[outcome] ?? '',
      canMark: !result && this.workout.result?.status !== 'skipped',
      plannedNotes: plan?.notes ?? '',
      actualNotes: result?.notes ?? '',
      plannedFields, actualFields,
      sets: setsOf(plan, result, plannedFields, actualFields),
      href: this.editHref(exercise_id),
      doneLabel: 'Mark ' + name + ' done',
      skipLabel: 'Skip ' + name,
      editLabel: 'Edit ' + name,
    };
  },

  async mark(row, outcome) {
    if (this.controlsDisabled || !row.canMark) return;
    const root = this.$root;
    const saved = await this.persist(() => this.client('/' + this.day + '/result/exercises/' + encodeURIComponent(row.id), 'PATCH', { outcome }),
      row.name + (outcome === 'completed' ? ' marked done.' : ' skipped.'));
    if (!saved || !this.loaded) return;
    if (!this.pendingExercises.length) this.selectPhase('result');
    this.$nextTick(() => requestAnimationFrame(() =>
      root.querySelector('#workout-tab-' + this.activePhase)?.focus({ preventScroll: true })));
  },

  startReorder(event) {
    startListDrag(event, (from, to) => this.reorder(from, to));
  },

  nudgeRow(event, direction) {
    nudgeListRow(event, direction, (from, to) => this.reorder(from, to));
  },

  async reorder(from, to) {
    if (this.controlsDisabled) return;
    const phase = this.activePhase;
    const exercises = this.workout[phase].exercises;
    const movable = phase === 'plan' ? this.pendingExercises : exercises;
    const ordered = reorderExercises(exercises, movable.map(({ exercise_id }) => exercise_id), from, to);
    if (ordered === exercises) return;
    const exercise_ids = ordered.map(({ exercise_id }) => exercise_id);
    await this.persist(() => this.client('/' + this.day + '/order', 'PATCH', { phase, exercise_ids }), 'Exercise order saved.');
  },

  async deleteWorkout() {
    if (!await confirmAction({ title: 'Delete workout day?', description: 'The plan and recorded result will be deleted.' })) return;
    await this.persist(() => this.client('/' + this.day, 'DELETE'), 'Workout day deleted.');
  },
}));
