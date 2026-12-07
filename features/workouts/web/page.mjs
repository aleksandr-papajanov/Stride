import { readFile } from 'node:fs/promises';
import { renderTemplate } from '../../../platform/web/assets.mjs';
import { renderCalendar } from '../../../platform/web/components/calendar.mjs';
import { renderBackControl } from '../../../platform/web/components/back-control.mjs';
import { renderEditorList } from '../../../platform/web/components/editor-list.mjs';
import { durationLimits, exerciseFormats, exerciseNameLimit, noteLimit, workoutKind, workoutsApiPath } from '../contract.mjs';

const read = (file) => readFile(new URL(file, import.meta.url), 'utf8');
const path = '/workouts';

export const workoutsPage = {
  path,
  title: 'Workouts',
  submenuTitle: 'Diary',
  async renderPage() {
    const [page, calendar] = await Promise.all([read('diary.html'), renderCalendar('Workout calendar')]);
    return renderTemplate(page, { api: workoutsApiPath, kind: workoutKind, calendar });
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
        id: 'selected-exercises', title: 'Exercises', beforeRows, show: '!skippedWorkout',
        rows: {
          each: 'exercise in draft.exercises', key: 'exercise.exercise_id',
          selected: 'selectedId === exercise.exercise_id', disabled: 'busy',
          select: 'selectExercise(exercise.exercise_id)', label: 'exercise.name', details: 'exerciseLabel(exercise)',
          remove: { label: 'removeExerciseLabel(exercise)', action: 'removeExercise(exercise.exercise_id)', show: 'showRemove(exercise)' },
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
