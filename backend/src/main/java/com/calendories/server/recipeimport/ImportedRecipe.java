package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeStep;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;

public record ImportedRecipe(String name, double portions, @JsonProperty("prep_time") int prepTime,
                             List<ImportedIngredient> ingredients, List<RecipeStep> steps,
                             @JsonProperty("image_url") String imageUrl) {
}
