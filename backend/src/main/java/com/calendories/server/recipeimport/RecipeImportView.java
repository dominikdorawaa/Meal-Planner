package com.calendories.server.recipeimport;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record RecipeImportView(UUID id, RecipeImportStatus status, List<Item> recipes, String error, Instant createdAt,
                                String sourceLabel) {

    public record Item(int index, ImportedRecipe recipe) {
    }
}
