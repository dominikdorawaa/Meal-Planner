package com.calendories.server.recipeimport;

import com.calendories.server.recipe.CookingAppliance;
import com.calendories.server.recipe.OvenMode;
import com.calendories.server.recipe.RecipeStep;

import java.util.List;

public record ExtractedRecipe(String name, double portions, int prepTime, Integer ovenTemperature,
                              Integer ovenTime,
                              OvenMode ovenMode, CookingAppliance appliance,
                              List<ExtractedIngredient> ingredients,
                              List<RecipeStep> steps, int dishPhoto) {
}
