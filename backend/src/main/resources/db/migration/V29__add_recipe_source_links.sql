ALTER TABLE recipes ADD COLUMN source_url varchar(2048);

ALTER TABLE recipe_imports ADD COLUMN source_label varchar(255);
