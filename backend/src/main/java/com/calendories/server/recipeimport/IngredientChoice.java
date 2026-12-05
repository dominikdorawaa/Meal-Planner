package com.calendories.server.recipeimport;

import java.util.List;
import java.util.Map;

record IngredientChoice(Integer product, Double amount, String unit, Estimate estimate, String label,
                        List<Alternative> alternatives) {

    record Estimate(String name, String per, Double kcal, Double protein, Double fat, Double carbs,
                    Map<String, Double> measures, Double amount, String unit) {
    }

    record Alternative(int product, String label) {
    }
}
