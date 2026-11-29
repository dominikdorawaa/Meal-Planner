package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeImageType;

public record ImportSource(String text, byte[] image, RecipeImageType imageType) {

    public boolean hasImage() {
        return image != null;
    }
}
