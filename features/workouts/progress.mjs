export function workoutExercises({ plan, result }) {
  const rows = new Map((plan?.exercises ?? []).map((exercise) => [
    exercise.exercise_id, { exercise_id: exercise.exercise_id, name: exercise.name, plan: exercise, result: null },
  ]));
  for (const exercise of result?.exercises ?? []) {
    const row = rows.get(exercise.exercise_id) ?? {
      exercise_id: exercise.exercise_id, name: exercise.name, plan: null,
    };
    rows.set(exercise.exercise_id, { ...row, result: exercise });
  }
  return [...rows.values()];
}

export function resultStatus(plan, exercises, { duration_minutes, start_time }) {
  const recorded = new Set(exercises.map(({ exercise_id }) => exercise_id));
  if (plan?.exercises.some(({ exercise_id }) => !recorded.has(exercise_id))) return 'in_progress';
  if (exercises.length && exercises.every(({ outcome }) => outcome === 'skipped') && !duration_minutes && !start_time) {
    return 'skipped';
  }
  return exercises.some(({ outcome }) => outcome !== 'completed') ? 'partial' : 'completed';
}
