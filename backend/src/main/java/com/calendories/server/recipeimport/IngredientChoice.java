package com.calendories.server.recipeimport;

import java.util.Map;

record IngredientChoice(Integer product, Double amount, String unit, Estimate estimate) {

    record Estimate(String name, String per, Double kcal, Double protein, Double fat, Double carbs,
                    Map<String, Double> measures, Double amount, String unit) {
    }
}
