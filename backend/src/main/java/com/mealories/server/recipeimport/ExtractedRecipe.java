package com.mealories.server.recipeimport;

import com.mealories.server.recipe.CookingAppliance;
import com.mealories.server.recipe.OvenMode;
import com.mealories.server.recipe.RecipeStep;

import java.util.List;

public record ExtractedRecipe(String name, double portions, int prepTime, Integer ovenTemperature,
                              Integer ovenTime,
                              OvenMode ovenMode, CookingAppliance appliance,
                              List<ExtractedIngredient> ingredients,
                              List<RecipeStep> steps, int dishPhoto) {
}
