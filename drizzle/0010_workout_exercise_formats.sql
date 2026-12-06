ALTER TABLE workout_exercises ADD COLUMN format TEXT NOT NULL DEFAULT 'strength'
  CHECK (format IN ('strength', 'bodyweight', 'assisted', 'distance', 'hold'));
