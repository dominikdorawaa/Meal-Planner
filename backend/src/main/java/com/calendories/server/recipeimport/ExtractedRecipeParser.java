package com.calendories.server.recipeimport;

import com.calendories.server.recipe.CookingAppliance;
import com.calendories.server.recipe.IngredientNames;
import com.calendories.server.recipe.IngredientSections;
import com.calendories.server.recipe.OvenMode;
import com.calendories.server.recipe.RecipeStep;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

final class ExtractedRecipeParser {

    static final Set<String> UNITS = Set.of("g", "ml", "piece", "tbsp", "tsp", "cup", "pinch", "clove", "slice");
    static final Map<String, String> UNIT_ALIASES = aliases(Map.of(
            "g", List.of("gram", "grams", "gramy", "gramów", "gr", "g."),
            "ml", List.of("mililitr", "mililitry", "mililitrów", "ml."),
            "piece", List.of("pieces", "pcs", "pc", "sztuka", "sztuki", "sztuk", "szt", "szt."),
            "tbsp", List.of("tablespoon", "tablespoons", "tbsp.", "łyżka", "łyżki", "łyżek", "łyż."),
            "tsp", List.of("teaspoon", "teaspoons", "tsp.", "łyżeczka", "łyżeczki", "łyżeczek", "łyżecz."),
            "cup", List.of("cups", "szklanka", "szklanki", "szklanek", "szkl."),
            "pinch", List.of("pinches", "szczypta", "szczypty", "szczypt"),
            "clove", List.of("cloves", "ząbek", "ząbki", "ząbków"),
            "slice", List.of("slices", "plaster", "plastry", "plastrów", "plasterek", "plasterki", "plasterków"),
            "kg", List.of("kilogram", "kilograms", "kilogramy", "kilogramów", "kg.")));
    static final Map<String, Measure> SCALED_UNITS = Map.of(
            "kg", new Measure(1000, "g"),
            "dag", new Measure(10, "g"),
            "dkg", new Measure(10, "g"),
            "l", new Measure(1000, "ml"),
            "litr", new Measure(1000, "ml"),
            "litry", new Measure(1000, "ml"),
            "litrów", new Measure(1000, "ml"),
            "liter", new Measure(1000, "ml"),
            "liters", new Measure(1000, "ml"));
    static final int MAX_RECIPES = 5;
    static final int MAX_INGREDIENTS = 50;
    static final int MAX_ALTERNATIVES = 2;
    static final int MAX_STEPS = 30;
    static final int MAX_NAME_LENGTH = 255;
    static final int MAX_STEP_TEXT_LENGTH = 2000;
    static final double MAX_AMOUNT = 5000;
    static final double MIN_AMOUNT = 0.1;
    static final double WEIGHT_MISMATCH = 2;
    static final double MAX_PORTIONS = 50;
    static final int MAX_PREP_MINUTES = 1440;
    static final int MAX_OVEN_TEMPERATURE = 300;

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
                recipes.add(new ExtractedRecipe(name, portions(node), prepTime(node),
                        ovenTemperature(node), ovenTime(node), ovenMode(node), appliance(node), ingredients,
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

    static JsonNode readObject(String content) {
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
            String name = IngredientNames.capitalize(text(node, "name", MAX_NAME_LENGTH));
            if (name.isEmpty() || ingredients.size() >= MAX_INGREDIENTS) {
                continue;
            }
            String search = text(node, "search", MAX_NAME_LENGTH);
            String unit = node.path("unit").asString("").trim().toLowerCase(Locale.ROOT);
            Double grams = positive(node.path("grams"), MAX_AMOUNT);
            Double amount = exact(node.path("amount"), MAX_AMOUNT * 1000);
            Measure measure = measure(unit, amount, grams);
            ingredients.add(new ExtractedIngredient(name, search.isEmpty() ? name : search, measure.amount(),
                    measure.unit(), grams, section(node.path("section")), alternatives(node.path("alternatives"), name)));
        }
        return grouped(ingredients);
    }

    private static List<ExtractedIngredient.Alternative> alternatives(JsonNode nodes, String ingredientName) {
        Set<String> seen = new HashSet<>(Set.of(ingredientName.toLowerCase(Locale.ROOT)));
        List<ExtractedIngredient.Alternative> alternatives = new ArrayList<>();
        for (JsonNode node : nodes) {
            String name = IngredientNames.capitalize(node.isString() ? limited(node.asString(), MAX_NAME_LENGTH)
                    : text(node, "name", MAX_NAME_LENGTH));
            String search = node.isString() ? "" : text(node, "search", MAX_NAME_LENGTH);
            if (!name.isEmpty() && alternatives.size() < MAX_ALTERNATIVES && seen.add(name.toLowerCase(Locale.ROOT))) {
                alternatives.add(alternative(node, name, search.isEmpty() ? name : search));
            }
        }
        return alternatives;
    }

    private static List<ExtractedIngredient> grouped(List<ExtractedIngredient> ingredients) {
        Map<Optional<String>, String> names = new LinkedHashMap<>();
        Map<Optional<String>, List<ExtractedIngredient>> groups = new LinkedHashMap<>();
        for (ExtractedIngredient ingredient : ingredients) {
            Optional<String> key = Optional.ofNullable(ingredient.section()).map(name -> name.toLowerCase(Locale.ROOT));
            names.putIfAbsent(key, ingredient.section());
            groups.computeIfAbsent(key, ignored -> new ArrayList<>()).add(ingredient);
        }
        if (groups.size() < 2) {
            return ingredients.stream().map(ingredient -> ingredient.withSection(null)).toList();
        }
        return groups.entrySet().stream()
                .flatMap(group -> group.getValue().stream()
                        .map(ingredient -> ingredient.withSection(names.get(group.getKey()))))
                .toList();
    }

    private static String section(JsonNode node) {
        String name = node.isString() ? node.asString().replaceAll("^[\\s\\p{Punct}]+|[\\s\\p{Punct}]+$", "") : "";
        if (name.isEmpty()) {
            return null;
        }
        if (name.equals(name.toUpperCase(Locale.ROOT))) {
            name = name.toLowerCase(Locale.ROOT);
        }
        return IngredientNames.capitalize(limited(name, IngredientSections.MAX_LENGTH));
    }

    private record Measure(double amount, String unit) {
    }

    private static Map<String, String> aliases(Map<String, List<String>> namesByUnit) {
        Map<String, String> aliases = new HashMap<>();
        namesByUnit.forEach((unit, names) -> names.forEach(name -> aliases.put(name, unit)));
        return Map.copyOf(aliases);
    }

    private static Measure measure(String rawUnit, Double rawAmount, Double grams) {
        String unit = UNIT_ALIASES.getOrDefault(rawUnit, rawUnit);
        Double amount = rawAmount;
        if (SCALED_UNITS.containsKey(unit)) {
            Measure scaled = SCALED_UNITS.get(unit);
            unit = scaled.unit();
            amount = amount == null ? null : amount * scaled.amount();
        }
        if (amount == null) {
            if (grams != null) {
                return new Measure(grams, "g");
            }
            return new Measure(1, UNITS.contains(unit) ? unit : "pinch");
        }
        if (!UNITS.contains(unit)) {
            return grams != null ? new Measure(grams, "g") : new Measure(rounded(amount), "piece");
        }
        if (("g".equals(unit) || "ml".equals(unit)) && grams != null
                && Math.max(grams, amount) >= WEIGHT_MISMATCH * Math.min(grams, amount)) {
            return new Measure(grams, unit);
        }
        return new Measure(rounded(amount), unit);
    }

    private static double rounded(double amount) {
        return Math.max(MIN_AMOUNT, Math.round(Math.min(amount, MAX_AMOUNT) * 10) / 10.0);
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

    private static Integer ovenTemperature(JsonNode node) {
        Double degrees = positive(node.path("oven_temperature"), MAX_OVEN_TEMPERATURE);
        return degrees == null ? null : (int) Math.round(degrees);
    }

    private static ExtractedIngredient.Alternative alternative(JsonNode node, String name, String search) {
        Double grams = positive(node.path("grams"), MAX_AMOUNT);
        Double amount = exact(node.path("amount"), MAX_AMOUNT * 1000);
        if (amount == null && grams == null) {
            return new ExtractedIngredient.Alternative(name, search);
        }
        String unit = node.path("unit").asString("").trim().toLowerCase(Locale.ROOT);
        Measure measure = measure(unit, amount, grams);
        return new ExtractedIngredient.Alternative(name, search, measure.amount(), measure.unit(), grams);
    }

    private static Integer ovenTime(JsonNode node) {
        Double minutes = positive(node.path("oven_time"), MAX_PREP_MINUTES);
        return minutes == null ? null : (int) Math.round(minutes);
    }

    private static OvenMode ovenMode(JsonNode node) {
        return appliance(node) == CookingAppliance.AIR_FRYER ? null : constant(node.path("oven_mode"), OvenMode.class);
    }

    private static CookingAppliance appliance(JsonNode node) {
        return constant(node.path("appliance"), CookingAppliance.class);
    }

    private static <T extends Enum<T>> T constant(JsonNode node, Class<T> type) {
        String name = node.asString("").trim().toUpperCase(Locale.ROOT);
        for (T value : type.getEnumConstants()) {
            if (value.name().equals(name)) {
                return value;
            }
        }
        return null;
    }

    private static Double positive(JsonNode node, double max) {
        Double value = exact(node, max);
        return value == null ? null : Math.round(value * 10) / 10.0;
    }

    private static Double exact(JsonNode node, double max) {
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
        return Math.min(value, max);
    }

    private static String text(JsonNode node, String field, int maxLength) {
        return limited(node.path(field).asString(""), maxLength);
    }

    private static String limited(String value, int maxLength) {
        String trimmed = value == null ? "" : value.trim();
        return trimmed.length() > maxLength ? trimmed.substring(0, maxLength).trim() : trimmed;
    }
}
