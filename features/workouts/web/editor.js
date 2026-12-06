import Alpine from '@alpinejs/csp';
import { dateKey, dateObject, parseCalendarDay } from '../../../platform/calendar.mjs';
import { jsonClient } from '../../../platform/client.mjs';
import { exerciseLimit, setsLimit, statusLabels, workoutsApiPath } from '../contract.mjs';
import { resultStatus, workoutExercises } from '../progress.mjs';

const request = jsonClient({ path: workoutsApiPath });
const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'full' });

function setDraft(reps = '', weight_kg = '') {
  return { key: crypto.randomUUID(), reps, weight_kg };
}

function phaseDraft(phase) {
  return {
    duration_minutes: phase?.duration_minutes ?? '',
    start_time: phase?.start_time ?? '',
    notes: phase?.notes ?? '',
    exercises: (phase?.exercises ?? []).map(({ sets, ...item }) => ({
      ...item, outcome: item.outcome ?? 'completed',
      sets: sets.map((set) => setDraft(set.reps, set.weight_kg ?? '')),
    })),
  };
}

function exerciseDraft(item, outcome, planned) {
  return {
    exercise_id: item.exercise_id, name: item.name, outcome, planned,
    notes: outcome === 'pending' ? '' : item.notes,
    sets: item.sets.map((set) => setDraft(set.reps, set.weight_kg ?? '')),
  };
}

Alpine.data('workoutEditor', () => ({
  day: '',
  part: 'plan',
  loaded: false,
  busy: false,
  message: '',
  catalog: [],
  plan: null,
  draft: phaseDraft(null),
  choice: '',
  selectedId: '',
  requestedExercise: '',
  skipWorkout: false,

  init() {
    const params = new URLSearchParams(location.search);
    const day = params.get('day');
    this.day = parseCalendarDay(day) ? day : dateKey(new Date());
    this.part = params.get('part') === 'result' ? 'result' : 'plan';
    this.requestedExercise = params.get('exercise') ?? '';
    this.load();
  },

  get recordingResult() {
    return this.part === 'result';
  },

  get heading() {
    return this.recordingResult ? 'Log workout' : 'Edit workout plan';
  },

  get dateLabel() {
    return this.day ? dateFormat.format(dateObject(this.day)) : '';
  },

  get backHref() {
    return '/workouts?' + new URLSearchParams({ day: this.day });
  },

  get saveLabel() {
    return this.recordingResult ? 'Save result' : 'Save plan';
  },

  get showRetry() {
    return !this.loaded && !this.busy;
  },

  get available() {
    const used = new Set(this.draft.exercises.map(({ exercise_id }) => exercise_id));
    return this.catalog.filter(({ id }) => !used.has(id));
  },

  get selected() {
    return this.draft.exercises.find(({ exercise_id }) => exercise_id === this.selectedId);
  },

  get skippedWorkout() {
    return this.recordingResult && this.skipWorkout;
  },

  get skippedExercise() {
    return this.recordingResult && this.selected?.outcome === 'skipped';
  },

  get showSelected() {
    return !this.skippedWorkout && Boolean(this.selected);
  },

  get cannotAdd() {
    return this.busy || !this.choice || this.draft.exercises.length >= exerciseLimit;
  },

  get cannotAddSet() {
    return this.busy || !this.selected || this.selected.sets.length >= setsLimit;
  },

  async load() {
    this.busy = true;
    try {
      const [session, catalog] = await Promise.all([request('/' + this.day), request('/exercises')]);
      this.catalog = catalog;
      this.plan = session.plan;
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
    this.draft = phaseDraft(session[this.part]);
    if (this.recordingResult) {
      this.skipWorkout = session.result?.status === 'skipped' && !session.result.exercises.length && !this.requestedExercise;
      this.draft.exercises = workoutExercises(session).map(({ plan, result }) => {
        const exercise = result?.outcome === 'skipped' && plan ? { ...plan, notes: result.notes } : result ?? plan;
        return exerciseDraft(exercise, result?.outcome ?? 'pending', Boolean(plan));
      });
    }
    this.selectedId = this.draft.exercises.some(({ exercise_id }) => exercise_id === this.requestedExercise)
      ? this.requestedExercise : this.draft.exercises[0]?.exercise_id ?? '';
  },

  addExercise() {
    if (this.cannotAdd) return;
    const exercise = this.available.find(({ id }) => id === this.choice);
    if (!exercise) return;
    this.draft.exercises.push({
      exercise_id: exercise.id, name: exercise.name, outcome: 'completed', sets: [setDraft()], notes: '',
    });
    this.selectedId = exercise.id;
    this.choice = '';
  },

  selectExercise(id) {
    this.selectedId = id;
  },

  removeExercise(id) {
    const planned = this.plan?.exercises.find(({ exercise_id }) => exercise_id === id);
    if (this.recordingResult && planned) {
      this.draft.exercises = this.draft.exercises.map((exercise) => exercise.exercise_id === id
        ? exerciseDraft(planned, 'pending', true) : exercise);
      return;
    }
    this.draft.exercises = this.draft.exercises.filter(({ exercise_id }) => exercise_id !== id);
    if (id === this.selectedId) this.selectedId = this.draft.exercises[0]?.exercise_id ?? '';
  },

  exerciseLabel(exercise) {
    const sets = exercise.sets.length + (exercise.sets.length === 1 ? ' set' : ' sets');
    if (!this.recordingResult) return sets;
    if (this.recordingResult && exercise.outcome === 'skipped') return statusLabels.skipped;
    return (statusLabels[exercise.outcome] ?? 'Not logged') + ' · ' + sets;
  },

  removeExerciseLabel(exercise) {
    if (this.recordingResult && exercise.planned) return 'Reset actual sets for ' + exercise.name;
    return 'Remove ' + exercise.name;
  },

  showRemove(exercise) {
    return !this.recordingResult || !exercise.planned || exercise.outcome !== 'pending';
  },

  recordSelected() {
    if (this.recordingResult && this.selected?.outcome === 'pending') this.selected.outcome = 'completed';
  },

  setLabel(index) {
    return 'Set ' + (index + 1);
  },

  plannedSetLabel(index) {
    if (!this.recordingResult) return '';
    const planned = this.plan?.exercises.find(({ exercise_id }) => exercise_id === this.selectedId)?.sets[index];
    if (!planned) return '';
    return 'Plan: ' + planned.reps + ' reps, ' + (planned.weight_kg === null ? 'bodyweight' : planned.weight_kg + ' kg');
  },

  removeSetLabel(index) {
    return 'Remove set ' + (index + 1);
  },

  addSet() {
    if (this.cannotAddSet) return;
    const last = this.selected.sets.at(-1);
    this.selected.sets.push(setDraft(last?.reps, last?.weight_kg));
    this.recordSelected();
  },

  removeSet(key) {
    this.selected.sets = this.selected.sets.filter((set) => set.key !== key);
    this.recordSelected();
  },

  payload() {
    const { duration_minutes, start_time, notes, exercises } = this.draft;
    const result = this.recordingResult;
    if (this.skippedWorkout) return { status: 'skipped', notes, exercises: [] };
    const data = {
      duration_minutes: duration_minutes === '' ? null : Number(duration_minutes),
      start_time: start_time || null,
      notes,
      exercises: exercises.filter(({ outcome }) => !result || outcome !== 'pending').map(({ exercise_id, outcome, notes, sets }) => ({
        exercise_id, notes, ...result && { outcome },
        sets: result && outcome === 'skipped' ? [] : sets.map(({ reps, weight_kg }) => ({
          reps: Number(reps), weight_kg: weight_kg === '' ? null : Number(weight_kg),
        })),
      })),
    };
    return result ? { ...data, status: resultStatus(this.plan, data.exercises, data) } : data;
  },

  async save() {
    if (this.busy || !this.loaded) return;
    this.busy = true;
    try {
      await request('/' + this.day + '/' + this.part, 'PUT', this.payload());
      location.assign(this.backHref);
    } catch (error) {
      this.message = error.message;
      this.busy = false;
      this.$nextTick(() => this.$refs.workoutStatus.focus());
    }
  },
}));
