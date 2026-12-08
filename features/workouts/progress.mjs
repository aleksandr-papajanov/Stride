export function workoutExercises({ plan, result, exercise_order = [] }) {
  const plans = new Map((plan?.exercises ?? []).map((exercise) => [exercise.exercise_id, exercise]));
  const rows = (result?.exercises ?? []).map((exercise) => {
    const { exercise_id, name } = exercise;
    const planned = plans.get(exercise_id);
    plans.delete(exercise_id);
    return { exercise_id, name, plan: planned ?? null, result: exercise };
  });
  const all = rows.concat(Array.from(plans.values(), (exercise) => ({
    exercise_id: exercise.exercise_id, name: exercise.name, plan: exercise, result: null,
  })));
  const byId = new Map(all.map((row) => [row.exercise_id, row]));
  const ordered = exercise_order.flatMap((id) => {
    const row = byId.get(id);
    byId.delete(id);
    return row ? [row] : [];
  });
  return [...ordered, ...byId.values()];
}

export function numberExercises(exercises) {
  return exercises.map((exercise, index) => ({ ...exercise, position: index + 1 }));
}

export function reorderExercises(exercises, movableIds, from, to) {
  const moved = new Map(exercises.map((exercise) => [exercise.exercise_id, exercise]));
  const order = [...movableIds];
  const fromIndex = order.indexOf(from);
  const toIndex = order.indexOf(to);
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return exercises;
  order.splice(fromIndex, 1);
  order.splice(toIndex, 0, from);
  const movable = new Set(movableIds);
  let index = 0;
  return exercises.map((exercise) => movable.has(exercise.exercise_id) ? moved.get(order[index++]) : exercise);
}

export function resultStatus(plan, exercises, { duration_minutes, start_time }) {
  const recorded = new Set(exercises.map(({ exercise_id }) => exercise_id));
  if (plan?.exercises.some(({ exercise_id }) => !recorded.has(exercise_id))) return 'in_progress';
  if (exercises.length && exercises.every(({ outcome }) => outcome === 'skipped') && !duration_minutes && !start_time) {
    return 'skipped';
  }
  return exercises.some(({ outcome }) => outcome !== 'completed') ? 'partial' : 'completed';
}
