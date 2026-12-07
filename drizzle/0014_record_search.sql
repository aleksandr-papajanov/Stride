CREATE VIRTUAL TABLE record_search USING fts5(body, record_id, owner_id UNINDEXED, kind UNINDEXED, tokenize='unicode61');
--> statement-breakpoint
INSERT INTO record_search (body, record_id, owner_id, kind)
SELECT r.name, r.id, r.owner_id, 'meal'
FROM stride_nutrition_entries r;
--> statement-breakpoint
CREATE TRIGGER record_search_meal_insert AFTER INSERT ON stride_nutrition_entries BEGIN
  INSERT INTO record_search (body, record_id, owner_id, kind)
  SELECT new.name, new.id, new.owner_id, 'meal';
END;
--> statement-breakpoint
CREATE TRIGGER record_search_meal_update AFTER UPDATE OF name ON stride_nutrition_entries
WHEN old.name IS NOT new.name BEGIN
  DELETE FROM record_search WHERE record_id MATCH '"' || old.id || '"' AND record_id = old.id AND owner_id = old.owner_id AND kind = 'meal';
  INSERT INTO record_search (body, record_id, owner_id, kind)
  SELECT new.name, new.id, new.owner_id, 'meal';
END;
--> statement-breakpoint
CREATE TRIGGER record_search_meal_delete AFTER DELETE ON stride_nutrition_entries BEGIN
  DELETE FROM record_search WHERE record_id MATCH '"' || old.id || '"' AND record_id = old.id AND owner_id = old.owner_id AND kind = 'meal';
END;
--> statement-breakpoint
INSERT INTO record_search (body, record_id, owner_id, kind)
SELECT r.name, r.id, r.owner_id, 'exercise'
FROM workout_exercises r;
--> statement-breakpoint
CREATE TRIGGER record_search_exercise_insert AFTER INSERT ON workout_exercises BEGIN
  INSERT INTO record_search (body, record_id, owner_id, kind)
  SELECT new.name, new.id, new.owner_id, 'exercise';
END;
--> statement-breakpoint
CREATE TRIGGER record_search_exercise_update AFTER UPDATE OF name ON workout_exercises
WHEN old.name IS NOT new.name BEGIN
  DELETE FROM record_search WHERE record_id MATCH '"' || old.id || '"' AND record_id = old.id AND owner_id = old.owner_id AND kind = 'exercise';
  INSERT INTO record_search (body, record_id, owner_id, kind)
  SELECT new.name, new.id, new.owner_id, 'exercise';
END;
--> statement-breakpoint
CREATE TRIGGER record_search_exercise_delete AFTER DELETE ON workout_exercises BEGIN
  DELETE FROM record_search WHERE record_id MATCH '"' || old.id || '"' AND record_id = old.id AND owner_id = old.owner_id AND kind = 'exercise';
END;
--> statement-breakpoint
INSERT INTO record_search (body, record_id, owner_id, kind)
SELECT coalesce(r.plan ->> '$.notes', '') || ' ' || coalesce(r.result ->> '$.notes', '') || ' ' ||
  coalesce((SELECT group_concat(coalesce(value ->> '$.name', '') || ' ' || coalesce(value ->> '$.notes', ''), ' ')
    FROM (SELECT value FROM json_each(r.plan, '$.exercises') UNION ALL SELECT value FROM json_each(r.result, '$.exercises'))), ''), r.day, r.owner_id, 'workout'
FROM workout_days r;
--> statement-breakpoint
CREATE TRIGGER record_search_workout_insert AFTER INSERT ON workout_days BEGIN
  INSERT INTO record_search (body, record_id, owner_id, kind)
  SELECT coalesce(new.plan ->> '$.notes', '') || ' ' || coalesce(new.result ->> '$.notes', '') || ' ' ||
  coalesce((SELECT group_concat(coalesce(value ->> '$.name', '') || ' ' || coalesce(value ->> '$.notes', ''), ' ')
    FROM (SELECT value FROM json_each(new.plan, '$.exercises') UNION ALL SELECT value FROM json_each(new.result, '$.exercises'))), ''), new.day, new.owner_id, 'workout';
END;
--> statement-breakpoint
CREATE TRIGGER record_search_workout_update AFTER UPDATE OF day, plan, result ON workout_days
WHEN old.day IS NOT new.day OR old.plan IS NOT new.plan OR old.result IS NOT new.result BEGIN
  DELETE FROM record_search WHERE record_id MATCH '"' || old.day || '"' AND record_id = old.day AND owner_id = old.owner_id AND kind = 'workout';
  INSERT INTO record_search (body, record_id, owner_id, kind)
  SELECT coalesce(new.plan ->> '$.notes', '') || ' ' || coalesce(new.result ->> '$.notes', '') || ' ' ||
  coalesce((SELECT group_concat(coalesce(value ->> '$.name', '') || ' ' || coalesce(value ->> '$.notes', ''), ' ')
    FROM (SELECT value FROM json_each(new.plan, '$.exercises') UNION ALL SELECT value FROM json_each(new.result, '$.exercises'))), ''), new.day, new.owner_id, 'workout';
END;
--> statement-breakpoint
CREATE TRIGGER record_search_workout_delete AFTER DELETE ON workout_days BEGIN
  DELETE FROM record_search WHERE record_id MATCH '"' || old.day || '"' AND record_id = old.day AND owner_id = old.owner_id AND kind = 'workout';
END;
--> statement-breakpoint
INSERT INTO record_search (body, record_id, owner_id, kind)
SELECT r.name || ' ' || r.description || ' ' || r.locations || ' ' || r.instructions, r.id, r.owner, 'profile'
FROM job_profiles r WHERE r.deleted_at IS NULL;
--> statement-breakpoint
CREATE TRIGGER record_search_profile_insert AFTER INSERT ON job_profiles BEGIN
  INSERT INTO record_search (body, record_id, owner_id, kind)
  SELECT new.name || ' ' || new.description || ' ' || new.locations || ' ' || new.instructions, new.id, new.owner, 'profile' WHERE new.deleted_at IS NULL;
END;
--> statement-breakpoint
CREATE TRIGGER record_search_profile_update AFTER UPDATE OF name, description, locations, instructions, deleted_at ON job_profiles
WHEN old.name IS NOT new.name OR old.description IS NOT new.description OR old.locations IS NOT new.locations OR old.instructions IS NOT new.instructions OR old.deleted_at IS NOT new.deleted_at BEGIN
  DELETE FROM record_search WHERE record_id MATCH '"' || old.id || '"' AND record_id = old.id AND owner_id = old.owner AND kind = 'profile';
  INSERT INTO record_search (body, record_id, owner_id, kind)
  SELECT new.name || ' ' || new.description || ' ' || new.locations || ' ' || new.instructions, new.id, new.owner, 'profile' WHERE new.deleted_at IS NULL;
END;
--> statement-breakpoint
CREATE TRIGGER record_search_profile_delete AFTER DELETE ON job_profiles BEGIN
  DELETE FROM record_search WHERE record_id MATCH '"' || old.id || '"' AND record_id = old.id AND owner_id = old.owner AND kind = 'profile';
END;
