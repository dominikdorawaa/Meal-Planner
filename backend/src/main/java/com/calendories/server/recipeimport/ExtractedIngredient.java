package com.calendories.server.recipeimport;

import java.util.List;

public record ExtractedIngredient(String name, String search, double amount, String unit, Double grams,
                                  String section, List<Alternative> alternatives) {

    public ExtractedIngredient {
        alternatives = alternatives == null ? List.of() : List.copyOf(alternatives);
    }

    public ExtractedIngredient(String name, String search, double amount, String unit, Double grams,
                               String section) {
        this(name, search, amount, unit, grams, section, List.of());
    }

    public ExtractedIngredient(String name, String search, double amount, String unit, Double grams) {
        this(name, search, amount, unit, grams, null);
    }

    ExtractedIngredient withSection(String found) {
        return new ExtractedIngredient(name, search, amount, unit, grams, found, alternatives);
    }

    ExtractedIngredient as(Alternative alternative) {
        if (alternative.amount() == null) {
            return new ExtractedIngredient(alternative.name(), alternative.search(), amount, unit, grams, section);
        }
        return new ExtractedIngredient(alternative.name(), alternative.search(), alternative.amount(),
                alternative.unit(), alternative.grams(), section);
    }

    public record Alternative(String name, String search, Double amount, String unit, Double grams) {

        public Alternative(String name, String search) {
            this(name, search, null, null, null);
        }
    }
}
