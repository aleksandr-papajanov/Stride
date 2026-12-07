CREATE VIRTUAL TABLE nutrition_catalog_search USING fts5(name, item_id, owner_id UNINDEXED, kind UNINDEXED, tokenize='unicode61');
--> statement-breakpoint
INSERT INTO nutrition_catalog_search (name, item_id, owner_id, kind)
SELECT json_extract(data, '$.name'), id, owner_id, 'product' FROM stride_nutrition_products
UNION ALL
SELECT json_extract(data, '$.name'), id, owner_id, 'recipe' FROM stride_nutrition_recipes;
--> statement-breakpoint
CREATE TRIGGER nutrition_search_product_insert AFTER INSERT ON stride_nutrition_products BEGIN
  INSERT INTO nutrition_catalog_search (name, item_id, owner_id, kind)
  VALUES (json_extract(new.data, '$.name'), new.id, new.owner_id, 'product');
END;
--> statement-breakpoint
CREATE TRIGGER nutrition_search_product_update AFTER UPDATE OF data ON stride_nutrition_products
WHEN json_extract(old.data, '$.name') IS NOT json_extract(new.data, '$.name') BEGIN
  UPDATE nutrition_catalog_search SET name = json_extract(new.data, '$.name')
  WHERE item_id MATCH '"' || old.id || '"' AND item_id = old.id AND owner_id = old.owner_id AND kind = 'product';
END;
--> statement-breakpoint
CREATE TRIGGER nutrition_search_product_delete AFTER DELETE ON stride_nutrition_products BEGIN
  DELETE FROM nutrition_catalog_search
  WHERE item_id MATCH '"' || old.id || '"' AND item_id = old.id AND owner_id = old.owner_id AND kind = 'product';
END;
--> statement-breakpoint
CREATE TRIGGER nutrition_search_recipe_insert AFTER INSERT ON stride_nutrition_recipes BEGIN
  INSERT INTO nutrition_catalog_search (name, item_id, owner_id, kind)
  VALUES (json_extract(new.data, '$.name'), new.id, new.owner_id, 'recipe');
END;
--> statement-breakpoint
CREATE TRIGGER nutrition_search_recipe_update AFTER UPDATE OF data ON stride_nutrition_recipes
WHEN json_extract(old.data, '$.name') IS NOT json_extract(new.data, '$.name') BEGIN
  UPDATE nutrition_catalog_search SET name = json_extract(new.data, '$.name')
  WHERE item_id MATCH '"' || old.id || '"' AND item_id = old.id AND owner_id = old.owner_id AND kind = 'recipe';
END;
--> statement-breakpoint
CREATE TRIGGER nutrition_search_recipe_delete AFTER DELETE ON stride_nutrition_recipes BEGIN
  DELETE FROM nutrition_catalog_search
  WHERE item_id MATCH '"' || old.id || '"' AND item_id = old.id AND owner_id = old.owner_id AND kind = 'recipe';
END;
