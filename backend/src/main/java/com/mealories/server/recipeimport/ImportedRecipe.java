package com.mealories.server.recipeimport;

import com.mealories.server.recipe.CookingAppliance;
import com.mealories.server.recipe.OvenMode;
import com.mealories.server.recipe.RecipeStep;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;

public record ImportedRecipe(String name, double portions, @JsonProperty("prep_time") int prepTime,
                             @JsonProperty("oven_temperature") Integer ovenTemperature,
                             @JsonProperty("oven_time") Integer ovenTime,
                             @JsonProperty("oven_mode") OvenMode ovenMode,
                             CookingAppliance appliance,
                             List<ImportedIngredient> ingredients, List<RecipeStep> steps,
                             @JsonProperty("image_url") String imageUrl,
                             @JsonProperty("source_url") String sourceUrl) {

    ImportedRecipe withImageUrl(String url) {
        return new ImportedRecipe(name, portions, prepTime, ovenTemperature, ovenTime, ovenMode, appliance, ingredients,
                steps, url, sourceUrl);
    }
}
