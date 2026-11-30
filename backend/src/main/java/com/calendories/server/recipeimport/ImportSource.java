package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeImageType;

import java.util.List;

public record ImportSource(String text, List<Image> images) {

    public record Image(byte[] content, RecipeImageType type) {
    }

    public ImportSource {
        images = images == null ? List.of() : List.copyOf(images);
    }

    public boolean hasImage() {
        return !images.isEmpty();
    }
}
