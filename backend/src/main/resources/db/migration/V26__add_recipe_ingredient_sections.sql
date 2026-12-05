ALTER TABLE recipe_ingredients ADD COLUMN section VARCHAR(80);
ALTER TABLE recipe_ingredients ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
