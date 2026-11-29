package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeStep;

import java.util.List;

public record ExtractedRecipe(String name, double portions, int prepTime, List<ExtractedIngredient> ingredients,
                              List<RecipeStep> steps, boolean dishPhoto) {
}
