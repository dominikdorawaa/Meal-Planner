package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeImageType;

import java.net.URI;
import java.util.List;

public record ImportSource(String text, List<Image> images, String sourceUrl, URI photo, boolean documentPages,
                           String noRecipeKey) {

    public record Image(byte[] content, RecipeImageType type) {
    }

    public ImportSource {
        images = images == null ? List.of() : List.copyOf(images);
    }

    public ImportSource(String text, List<Image> images, String sourceUrl, URI photo, boolean documentPages) {
        this(text, images, sourceUrl, photo, documentPages, RecipeImportService.NO_RECIPE);
    }

    public ImportSource(String text, List<Image> images) {
        this(text, images, null, null, false);
    }

    public ImportSource(String text, List<Image> images, String sourceUrl, URI photo) {
        this(text, images, sourceUrl, photo, false);
    }

    public boolean hasImage() {
        return !images.isEmpty();
    }
}
