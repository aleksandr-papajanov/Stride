import { readFile } from 'node:fs/promises';
import { renderTemplate } from '../../../platform/web/assets.mjs';
import { renderCalendar } from '../../../platform/web/components/calendar.mjs';
import { renderBackControl } from '../../../platform/web/components/back-control.mjs';
import { renderEditorList } from '../../../platform/web/components/editor-list.mjs';
import { durationLimits, exerciseFormats, exerciseNameLimit, noteLimit, workoutKind, workoutsApiPath } from '../contract.mjs';

const read = (file) => readFile(new URL(file, import.meta.url), 'utf8');
const path = '/workouts';
const reorderHandle = await readFile(new URL('../../../platform/web/components/reorder-handle.html', import.meta.url), 'utf8');

export const workoutsPage = {
  path,
  title: 'Workouts',
  icon: 'fitness_center',
  submenuTitle: 'Diary',
  async renderPage() {
    const [page, calendar, cards] = await Promise.all([
      read('diary.html'), renderCalendar('Workout calendar'), read('exercise-cards.html'),
    ]);
    return renderTemplate(page, {
      api: workoutsApiPath, kind: workoutKind, calendar,
      planCards: renderTemplate(cards, { rows: 'planRows', handle: renderTemplate(reorderHandle, { show: 'pendingExercises.length > 1' }) }),
      resultCards: renderTemplate(cards, { rows: 'resultRows', handle: renderTemplate(reorderHandle, { show: 'resultCount > 1' }) }),
    });
  },
};

export const workoutEditPage = {
  path: path + '/edit',
  section: path,
  title: 'Edit workout',
  async renderPage() {
    const [page, beforeRows] = await Promise.all([read('editor.html'), read('exercise-picker.html')]);
    return renderTemplate(page, {
      backControl: renderBackControl('Back to workouts', { href: path, binding: 'backHref' }),
      exerciseList: renderEditorList({
        id: 'selected-exercises', title: 'Exercises', beforeRows, show: '!skipWorkout',
        rows: {
          each: 'exercise in draft.exercises', key: 'exercise.exercise_id',
          selected: 'selectedId === exercise.exercise_id', disabled: 'busy',
          select: 'selectExercise(exercise.exercise_id)', label: 'exercise.name', details: 'exerciseLabel(exercise)',
          sortKey: 'canReorder ? exercise.exercise_id : null',
          handle: renderTemplate(reorderHandle, { show: 'canReorder' }),
          remove: { label: 'removeExerciseLabel(exercise)', action: 'removeExercise(exercise.exercise_id)' },
        },
      }),
      durationMax: durationLimits.max, noteLimit,
    });
  },
};

export const exercisesPage = {
  path: path + '/exercises',
  section: path,
  title: 'Exercises',
  inSubmenu: true,
  async renderPage() {
    return renderTemplate(await read('exercises.html'), {
      exerciseNameLimit,
      formatOptions: Object.entries(exerciseFormats).map(([key, { label }]) => '<option value="' + key + '">' + label + '</option>').join(''),
      exerciseList: renderEditorList({
        id: 'exercise-catalog-title', title: 'Exercise catalog',
        create: { label: 'New exercise', action: 'newExercise', disabled: 'busy' },
        empty: { show: '!exercises.length', text: 'No exercises yet.' },
        rows: {
          each: 'exercise in exercises', key: 'exercise.id', selected: 'selectedId === exercise.id', disabled: 'busy',
          select: 'edit(exercise)', label: 'exercise.name', details: 'formatLabel(exercise)',
          remove: { label: 'deleteLabel(exercise)', action: 'remove(exercise)' },
        },
      }),
    });
  },
};
