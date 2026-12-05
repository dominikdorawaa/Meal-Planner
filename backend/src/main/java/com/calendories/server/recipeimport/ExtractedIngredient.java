package com.calendories.server.recipeimport;

public record ExtractedIngredient(String name, String search, double amount, String unit, Double grams,
                                  String section) {

    public ExtractedIngredient(String name, String search, double amount, String unit, Double grams) {
        this(name, search, amount, unit, grams, null);
    }

    ExtractedIngredient withSection(String found) {
        return new ExtractedIngredient(name, search, amount, unit, grams, found);
    }
}
