package com.calendories.server.recipeimport;

import java.util.List;

public record RecipeImportsView(List<RecipeImportView> imports, ImportQuotaStatus quota) {
}
