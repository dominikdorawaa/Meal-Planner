package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeStep;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

final class ExtractedRecipeParser {

    static final Set<String> UNITS = Set.of("g", "ml", "piece", "tbsp", "tsp", "cup", "pinch", "clove", "slice");
    static final int MAX_RECIPES = 5;
    static final int MAX_INGREDIENTS = 50;
    static final int MAX_STEPS = 30;
    static final int MAX_NAME_LENGTH = 255;
    static final int MAX_STEP_TEXT_LENGTH = 2000;
    static final double MAX_AMOUNT = 5000;
    static final double MAX_PORTIONS = 50;
    static final int MAX_PREP_MINUTES = 1440;

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private ExtractedRecipeParser() {
    }

    static List<ExtractedRecipe> parse(String content) {
        JsonNode root = readObject(content);
        List<ExtractedRecipe> recipes = new ArrayList<>();
        for (JsonNode node : root.path("recipes")) {
            String name = text(node, "name", MAX_NAME_LENGTH);
            List<ExtractedIngredient> ingredients = ingredients(node.path("ingredients"));
            if (!name.isEmpty() && !ingredients.isEmpty() && recipes.size() < MAX_RECIPES) {
                recipes.add(new ExtractedRecipe(name, portions(node), prepTime(node), ingredients,
                        steps(node.path("steps")), dishPhoto(node.path("dish_photo"))));
            }
        }
        return recipes;
    }

    private static int dishPhoto(JsonNode node) {
        if (node.isBoolean()) {
            return node.asBoolean() ? 1 : 0;
        }
        return node.isIntegralNumber() && node.asInt() > 0 ? node.asInt() : 0;
    }

    private static JsonNode readObject(String content) {
        int start = content == null ? -1 : content.indexOf('{');
        int end = content == null ? -1 : content.lastIndexOf('}');
        if (start < 0 || end < start) {
            throw new RecipeReaderException(RecipeReaderException.Reason.FAILED, "Model answer has no JSON object");
        }
        try {
            return MAPPER.readTree(content.substring(start, end + 1));
        } catch (JacksonException exception) {
            throw new RecipeReaderException(RecipeReaderException.Reason.FAILED, exception);
        }
    }

    private static List<ExtractedIngredient> ingredients(JsonNode nodes) {
        List<ExtractedIngredient> ingredients = new ArrayList<>();
        for (JsonNode node : nodes) {
            String name = text(node, "name", MAX_NAME_LENGTH);
            if (name.isEmpty() || ingredients.size() >= MAX_INGREDIENTS) {
                continue;
            }
            String search = text(node, "search", MAX_NAME_LENGTH);
            String unit = node.path("unit").asString("").trim().toLowerCase(Locale.ROOT);
            Double grams = positive(node.path("grams"), MAX_AMOUNT);
            Double amount = positive(node.path("amount"), MAX_AMOUNT);
            if (!UNITS.contains(unit) || amount == null) {
                unit = "g";
                amount = grams == null ? 100.0 : grams;
            }
            ingredients.add(new ExtractedIngredient(name, search.isEmpty() ? name : search, amount, unit, grams));
        }
        return ingredients;
    }

    private static List<RecipeStep> steps(JsonNode nodes) {
        List<RecipeStep> steps = new ArrayList<>();
        for (JsonNode node : nodes) {
            String text = node.isString() ? limited(node.asString(), MAX_STEP_TEXT_LENGTH)
                    : text(node, "text", MAX_STEP_TEXT_LENGTH);
            String name = node.isString() ? "" : text(node, "name", RecipeStep.MAX_NAME_LENGTH);
            if (!text.isEmpty() && steps.size() < MAX_STEPS) {
                steps.add(new RecipeStep(name, text));
            }
        }
        return steps;
    }

    private static double portions(JsonNode node) {
        Double portions = positive(node.path("portions"), MAX_PORTIONS);
        return portions == null ? 1 : Math.round(portions * 2) / 2.0;
    }

    private static int prepTime(JsonNode node) {
        Double minutes = positive(node.path("prep_time"), MAX_PREP_MINUTES);
        return minutes == null ? 0 : (int) Math.round(minutes);
    }

    private static Double positive(JsonNode node, double max) {
        if (!node.isNumber() && !node.isString()) {
            return null;
        }
        double value;
        try {
            value = node.isNumber() ? node.asDouble() : Double.parseDouble(node.asString().trim().replace(',', '.'));
        } catch (NumberFormatException exception) {
            return null;
        }
        if (!(value > 0)) {
            return null;
        }
        return Math.round(Math.min(value, max) * 10) / 10.0;
    }

    private static String text(JsonNode node, String field, int maxLength) {
        return limited(node.path(field).asString(""), maxLength);
    }

    private static String limited(String value, int maxLength) {
        String trimmed = value == null ? "" : value.trim();
        return trimmed.length() > maxLength ? trimmed.substring(0, maxLength).trim() : trimmed;
    }
}
