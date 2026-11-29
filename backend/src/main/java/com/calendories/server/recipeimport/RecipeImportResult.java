package com.calendories.server.recipeimport;

import java.util.List;

public record RecipeImportResult(List<ImportedRecipe> recipes, ImportQuotaStatus quota) {
}
