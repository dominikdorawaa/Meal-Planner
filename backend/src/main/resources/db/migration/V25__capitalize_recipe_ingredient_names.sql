UPDATE recipe_ingredients
SET name = upper(left(name, 1)) || substr(name, 2)
WHERE left(name, 1) <> upper(left(name, 1));
