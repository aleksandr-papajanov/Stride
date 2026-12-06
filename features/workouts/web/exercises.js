import Alpine from '@alpinejs/csp';
import { confirmAction } from '../../../platform/web/components/confirm-action.js';
import { jsonClient } from '../../../platform/client.mjs';
import { defaultExerciseFormat, exerciseFormats, workoutsApiPath } from '../contract.mjs';

const request = jsonClient({ path: workoutsApiPath + '/exercises' });

Alpine.data('exerciseCatalog', () => ({
  exercises: [],
  selectedId: '',
  name: '',
  format: defaultExerciseFormat,
  loaded: false,
  busy: false,
  message: '',

  init() {
    this.load();
  },

  get heading() {
    return this.selectedId ? 'Edit exercise' : 'New exercise';
  },

  get saveLabel() {
    return this.selectedId ? 'Save exercise' : 'Add exercise';
  },

  get showRetry() {
    return !this.loaded && !this.busy;
  },

  formatLabel(exercise) {
    return exerciseFormats[exercise.format ?? defaultExerciseFormat].label;
  },

  async load() {
    await this.perform(async () => {
      this.exercises = await request();
      this.loaded = true;
      this.message = '';
    });
  },

  async perform(action) {
    if (this.busy) return;
    this.busy = true;
    try {
      await action();
    } catch (error) {
      this.message = error.message;
    } finally {
      this.busy = false;
    }
  },

  newExercise() {
    this.selectedId = '';
    this.name = '';
    this.format = defaultExerciseFormat;
    this.$nextTick(() => this.$refs.exerciseName.focus());
  },

  edit(exercise) {
    this.selectedId = exercise.id;
    this.name = exercise.name;
    this.format = exercise.format ?? defaultExerciseFormat;
    this.$refs.exerciseName.focus();
  },

  deleteLabel(exercise) {
    return 'Delete ' + exercise.name;
  },

  async save() {
    await this.perform(async () => {
      const data = { name: this.name, format: this.format };
      const saved = this.selectedId ? await request('/' + this.selectedId, 'PUT', data) : await request('', 'POST', data);
      this.exercises = [...this.exercises.filter(({ id }) => id !== saved.id), saved]
        .sort((a, b) => a.name.localeCompare(b.name));
      this.selectedId = saved.id;
      this.name = saved.name;
      this.format = saved.format;
      this.message = 'Exercise saved.';
    });
  },

  async remove(exercise) {
    if (!await confirmAction({ title: 'Delete exercise from the catalog?', description: exercise.name })) return;
    await this.perform(async () => {
      await request('/' + exercise.id, 'DELETE');
      this.exercises = this.exercises.filter(({ id }) => id !== exercise.id);
      if (this.selectedId === exercise.id) this.newExercise();
      this.message = 'Exercise deleted.';
    });
  },
}));
