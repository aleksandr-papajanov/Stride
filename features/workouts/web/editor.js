import Alpine from '@alpinejs/csp';
import { dateKey, dateObject, parseCalendarDay } from '../../../platform/calendar.mjs';
import { jsonClient } from '../../../platform/client.mjs';
import { nudgeListRow, startListDrag } from '../../../platform/web/components/reorder.js';
import { defaultExerciseFormat, exerciseFormats, exerciseLimit, exerciseMetrics, setsLimit, statusLabels, workoutsApiPath } from '../contract.mjs';
import { reorderExercises, workoutExercises } from '../progress.mjs';
import { setSummary } from './metrics.js';

const request = jsonClient({ path: workoutsApiPath });
const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'full' });

function setDraft(format, values = {}) {
  const fields = exerciseMetrics(format).map(({ key }) => [key, values[key] ?? '']);
  return { key: crypto.randomUUID(), ...Object.fromEntries(fields) };
}

function setPayload(set, format) {
  return Object.fromEntries(exerciseMetrics(format).map(({ key }) => [
    key, set[key] === '' ? null : Number(set[key]),
  ]));
}

function detailsDraft(details) {
  return {
    duration_minutes: details?.duration_minutes ?? '',
    start_time: details?.start_time ?? '',
    notes: details?.notes ?? '',
  };
}

function phaseDraft(item = {}, fallback = defaultExerciseFormat) {
  const format = item.format ?? fallback;
  return {
    format, notes: item.notes ?? '',
    sets: (item.sets?.length ? item.sets : [{}]).map((set) => setDraft(format, set)),
  };
}

function exerciseDraft({ exercise_id, name, plan, result, format }) {
  return {
    exercise_id, name, format: format ?? defaultExerciseFormat,
    plan: plan ? phaseDraft(plan) : result ? null : phaseDraft({}, format),
    actual: result ? phaseDraft(result.outcome === 'skipped' && plan ? { ...plan, notes: result.notes } : result) : null,
    hadPlan: Boolean(plan),
    outcome: result?.outcome ?? 'pending',
  };
}

function phasePayload(phase) {
  return { format: phase.format, notes: phase.notes, sets: phase.sets.map((set) => setPayload(set, phase.format)) };
}

Alpine.data('workoutEditor', () => ({
  day: '',
  loaded: false,
  busy: false,
  message: '',
  catalog: [],
  details: detailsDraft(null),
  draft: { exercises: [] },
  choice: '',
  selectedId: '',
  requestedExercise: '',
  skipWorkout: false,

  init() {
    const params = new URLSearchParams(location.search);
    const day = params.get('day');
    this.day = parseCalendarDay(day) ? day : dateKey(new Date());
    this.requestedExercise = params.get('exercise') ?? '';
    this.load();
  },

  get dateLabel() {
    return this.day ? dateFormat.format(dateObject(this.day)) : '';
  },

  get backHref() {
    return '/workouts?' + new URLSearchParams({ day: this.day });
  },

  get showRetry() {
    return !this.loaded && !this.busy;
  },

  get available() {
    const used = new Set(this.draft.exercises.map(({ exercise_id }) => exercise_id));
    return this.catalog.filter(({ id }) => !used.has(id));
  },

  get selectedRow() {
    return this.draft.exercises.find(({ exercise_id }) => exercise_id === this.selectedId);
  },

  get selected() {
    const row = this.selectedRow;
    return row?.outcome === 'pending' ? row.plan : row?.actual;
  },

  get canReorder() {
    return this.draft.exercises.length > 1;
  },

  startReorder(event) {
    startListDrag(event, (from, to) => this.reorder(from, to));
  },

  nudgeRow(event, direction) {
    nudgeListRow(event, direction, (from, to) => this.reorder(from, to));
  },

  reorder(from, to) {
    if (this.busy) return;
    const movable = this.draft.exercises.map(({ exercise_id }) => exercise_id);
    this.draft.exercises = reorderExercises(this.draft.exercises, movable, from, to);
  },

  get skippedExercise() {
    return this.selectedRow?.outcome === 'skipped';
  },

  get showSelected() {
    return !this.skipWorkout && Boolean(this.selected);
  },

  get selectedMetrics() {
    return exerciseMetrics(this.selected?.format);
  },

  get catalogFormat() {
    return this.catalog.find(({ id }) => id === this.selectedId)?.format;
  },

  get canUseCatalogFormat() {
    return Boolean(this.catalogFormat && this.selected?.format !== this.catalogFormat);
  },

  get catalogFormatLabel() {
    return this.catalogFormat ? exerciseFormats[this.catalogFormat].label : '';
  },

  useCatalogFormat() {
    if (!this.canUseCatalogFormat) return;
    this.selected.sets = this.selected.sets.map((set) => setDraft(this.catalogFormat, set));
    this.selected.format = this.catalogFormat;
  },

  get cannotAdd() {
    return this.busy || !this.choice || this.draft.exercises.length >= exerciseLimit * 2;
  },

  get cannotAddSet() {
    return this.busy || !this.selected || this.selected.sets.length >= setsLimit;
  },

  async load() {
    this.busy = true;
    try {
      const [session, catalog] = await Promise.all([request('/' + this.day), request('/exercises')]);
      this.catalog = catalog;
      this.setDraft(session);
      this.loaded = true;
      this.message = '';
    } catch (error) {
      this.message = error.message;
    } finally {
      this.busy = false;
    }
  },

  setDraft(session) {
    this.details = detailsDraft(session.details);
    this.skipWorkout = session.result?.status === 'skipped' && !session.result.exercises.length && !this.requestedExercise;
    this.draft.exercises = workoutExercises(session).map(exerciseDraft);
    this.selectedId = this.draft.exercises.some(({ exercise_id }) => exercise_id === this.requestedExercise)
      ? this.requestedExercise : this.draft.exercises[0]?.exercise_id ?? '';
  },

  addExercise() {
    if (this.cannotAdd) return;
    const exercise = this.available.find(({ id }) => id === this.choice);
    if (!exercise) return;
    this.draft.exercises.push(exerciseDraft({ ...exercise, exercise_id: exercise.id }));
    this.selectedId = exercise.id;
    this.choice = '';
  },

  selectExercise(id) {
    this.selectedId = id;
  },

  removeExercise(id) {
    this.draft.exercises = this.draft.exercises.filter(({ exercise_id }) => exercise_id !== id);
    if (id === this.selectedId) this.selectedId = this.draft.exercises[0]?.exercise_id ?? '';
  },

  exerciseLabel(exercise) {
    if (exercise.outcome === 'skipped') return statusLabels.skipped;
    const phase = exercise.outcome === 'pending' ? exercise.plan : exercise.actual;
    const count = phase.sets.length;
    return (statusLabels[exercise.outcome] ?? 'Planned') + ' · ' + count + (count === 1 ? ' set' : ' sets');
  },

  removeExerciseLabel(exercise) {
    return 'Remove ' + exercise.name;
  },

  changeOutcome(event) {
    const row = this.selectedRow;
    const outcome = event.target.value;
    if (outcome === 'pending') row.plan ??= phaseDraft(row.actual ?? {}, row.format);
    else {
      const plan = row.plan;
      if (plan && !row.hadPlan && !plan.notes.trim() && plan.sets.every((set) =>
        exerciseMetrics(plan.format).every(({ key }) => set[key] === ''))) row.plan = null;
      row.actual ??= phaseDraft(row.plan ? { ...row.plan, notes: '' } : {}, row.format);
    }
    row.outcome = outcome;
  },

  setLabel(index) {
    return 'Set ' + (index + 1);
  },

  plannedSetLabel(index) {
    const row = this.selectedRow;
    const planned = row?.outcome !== 'pending' && row?.plan?.sets[index];
    return planned ? 'Plan: ' + setSummary(setPayload(planned, row.plan.format), row.plan.format) : '';
  },

  removeSetLabel(index) {
    return 'Remove set ' + (index + 1);
  },

  addSet() {
    if (this.cannotAddSet) return;
    const last = this.selected.sets.at(-1);
    this.selected.sets.push(setDraft(this.selected.format, last));
  },

  removeSet(key) {
    this.selected.sets = this.selected.sets.filter((set) => set.key !== key);
  },

  payload() {
    const { duration_minutes, start_time, notes } = this.details;
    const details = {
      duration_minutes: duration_minutes === '' ? null : Number(duration_minutes),
      start_time: start_time || null,
      notes,
    };
    return {
      details,
      skipped: this.skipWorkout,
      exercises: this.draft.exercises.flatMap(({ exercise_id, outcome, plan, actual }) => {
        const result = !this.skipWorkout && outcome !== 'pending'
          ? { ...phasePayload(actual), outcome, ...(outcome === 'skipped' && { sets: [] }) } : null;
        return plan || result ? [{ exercise_id, plan: plan ? phasePayload(plan) : null, result }] : [];
      }),
    };
  },

  async save() {
    if (this.busy || !this.loaded) return;
    this.busy = true;
    try {
      await request('/' + this.day, 'PUT', this.payload());
      location.assign(this.backHref);
    } catch (error) {
      this.message = error.message;
      this.busy = false;
      this.$nextTick(() => this.$refs.workoutStatus.focus());
    }
  },
}));
