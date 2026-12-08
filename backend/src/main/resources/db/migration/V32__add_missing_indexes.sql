CREATE INDEX recipe_ingredients_recipe_idx ON recipe_ingredients (recipe_id);
CREATE INDEX recipe_ingredients_product_idx ON recipe_ingredients (product_id);
CREATE INDEX user_meals_product_idx ON user_meals (product_id);
CREATE INDEX shopping_list_user_idx ON shopping_list (user_id);
CREATE INDEX shopping_list_recipes_user_idx ON shopping_list_recipes (user_id);
