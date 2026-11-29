package com.calendories.server.recipeimport;

import java.util.List;
import java.util.Locale;

public interface RecipeReader {

    List<ExtractedRecipe> read(ImportSource source, Locale language);
}
