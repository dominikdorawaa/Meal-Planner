package com.calendories.server.recipe;

import java.util.List;
import java.util.Objects;

public final class IngredientSections {

    public static final int MAX_LENGTH = 80;

    private IngredientSections() {
    }

    public static void arrange(List<RecipeIngredient> ingredients) {
        for (int index = 0; index < ingredients.size(); index++) {
            RecipeIngredient ingredient = ingredients.get(index);
            ingredient.setPosition(index);
            ingredient.setSection(clean(ingredient.getSection()));
        }
        long sections = ingredients.stream()
                .map(RecipeIngredient::getSection)
                .filter(Objects::nonNull)
                .distinct()
                .count();
        if (sections < 2) {
            ingredients.forEach(ingredient -> ingredient.setSection(null));
        }
    }

    private static String clean(String section) {
        if (section == null || section.isBlank()) {
            return null;
        }
        String trimmed = section.strip();
        return trimmed.length() > MAX_LENGTH ? trimmed.substring(0, MAX_LENGTH).strip() : trimmed;
    }
}
