package com.calendories.server.recipeimport;

import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

final class IngredientChoiceParser {

    static final int MAX_LABEL_LENGTH = 40;

    private IngredientChoiceParser() {
    }

    static Map<Integer, IngredientChoice> parse(String content) {
        Map<Integer, IngredientChoice> choices = new HashMap<>();
        for (JsonNode node : ExtractedRecipeParser.readObject(content).path("ingredients")) {
            if (node.path("id").isNumber()) {
                choices.put(node.path("id").asInt(), new IngredientChoice(integer(node.path("product")),
                        number(node.path("amount")), unit(node), estimate(node.path("estimate")),
                        label(node), alternatives(node.path("alternatives"))));
            }
        }
        return choices;
    }

    private static IngredientChoice.Estimate estimate(JsonNode node) {
        if (!node.isObject()) {
            return null;
        }
        Map<String, Double> measures = new LinkedHashMap<>();
        node.path("measures").properties().forEach(entry -> {
            Double grams = number(entry.getValue());
            if (grams != null) {
                measures.put(entry.getKey().trim().toLowerCase(Locale.ROOT), grams);
            }
        });
        return new IngredientChoice.Estimate(node.path("name").asString("").trim(),
                node.path("per").asString("").trim().toLowerCase(Locale.ROOT), number(node.path("kcal")),
                number(node.path("protein")), number(node.path("fat")), number(node.path("carbs")), measures,
                number(node.path("amount")), unit(node));
    }

    private static List<IngredientChoice.Alternative> alternatives(JsonNode nodes) {
        List<IngredientChoice.Alternative> alternatives = new ArrayList<>();
        for (JsonNode node : nodes) {
            Integer product = integer(node.path("product"));
            if (product != null) {
                alternatives.add(new IngredientChoice.Alternative(product, label(node)));
            }
        }
        return alternatives;
    }

    private static String label(JsonNode node) {
        String label = node.path("label").asString("").trim();
        return label.length() > MAX_LABEL_LENGTH ? label.substring(0, MAX_LABEL_LENGTH).trim() : label;
    }

    private static String unit(JsonNode node) {
        String unit = node.path("unit").asString("").trim().toLowerCase(Locale.ROOT);
        return unit.isEmpty() ? null : unit;
    }

    private static Integer integer(JsonNode node) {
        return node.isNumber() ? node.asInt() : null;
    }

    private static Double number(JsonNode node) {
        if (!node.isNumber()) {
            return null;
        }
        double value = node.asDouble();
        return Double.isFinite(value) && value >= 0 ? value : null;
    }
}
