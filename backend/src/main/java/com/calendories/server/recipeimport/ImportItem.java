package com.calendories.server.recipeimport;

public record ImportItem(ImportedRecipe recipe, ImportItemState state) {

    ImportItem withState(ImportItemState changed) {
        return new ImportItem(recipe, changed);
    }
}
