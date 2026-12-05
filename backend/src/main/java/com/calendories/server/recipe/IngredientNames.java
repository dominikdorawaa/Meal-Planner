package com.calendories.server.recipe;

public final class IngredientNames {

    private IngredientNames() {
    }

    public static String capitalize(String name) {
        if (name == null || name.isEmpty()) {
            return name;
        }
        int first = name.codePointAt(0);
        if (!Character.isLetter(first)) {
            return name;
        }
        return new StringBuilder(name.length())
                .appendCodePoint(Character.toTitleCase(first))
                .append(name, Character.charCount(first), name.length())
                .toString();
    }
}
