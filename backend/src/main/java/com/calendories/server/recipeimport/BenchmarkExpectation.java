package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeStep;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.stream.Collectors;

record BenchmarkExpectation(List<RecipeExpectation> recipes) {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    record RecipeExpectation(Double portions, int minSteps, List<String> stepsContain,
                             List<IngredientExpectation> ingredients) {
    }

    record IngredientExpectation(List<String> match, Double minGrams, Double maxGrams, Double amount, String unit,
                                 List<String> search, List<String> section) {

        String label() {
            return match.getFirst();
        }
    }

    static BenchmarkExpectation parse(String json) {
        JsonNode root;
        try {
            root = MAPPER.readTree(json);
        } catch (JacksonException exception) {
            throw new IllegalArgumentException("Invalid expected.json", exception);
        }
        List<RecipeExpectation> recipes = new ArrayList<>();
        for (JsonNode recipe : root.path("recipes")) {
            List<IngredientExpectation> ingredients = new ArrayList<>();
            for (JsonNode ingredient : recipe.path("ingredients")) {
                JsonNode grams = ingredient.path("grams");
                ingredients.add(new IngredientExpectation(alternatives(ingredient.path("match")),
                        grams.isArray() ? grams.path(0).asDouble() : null,
                        grams.isArray() ? grams.path(1).asDouble() : null,
                        ingredient.path("amount").isNumber() ? ingredient.path("amount").asDouble() : null,
                        ingredient.path("unit").asString(null),
                        ingredient.has("search") ? alternatives(ingredient.path("search")) : List.of(),
                        ingredient.has("section") ? options(ingredient.path("section")) : null));
            }
            List<String> stepsContain = new ArrayList<>();
            recipe.path("steps_contain").forEach(text -> stepsContain.add(text.asString().toLowerCase(Locale.ROOT)));
            recipes.add(new RecipeExpectation(recipe.path("portions").isNumber() ? recipe.path("portions").asDouble() : null,
                    recipe.path("min_steps").asInt(1), stepsContain, ingredients));
        }
        if (!root.path("recipes").isArray()) {
            throw new IllegalArgumentException("expected.json needs a recipes list");
        }
        return new BenchmarkExpectation(recipes);
    }

    private static List<String> alternatives(JsonNode node) {
        List<String> values = options(node);
        if (values.isEmpty()) {
            throw new IllegalArgumentException("Every expected ingredient needs a match");
        }
        return values;
    }

    private static List<String> options(JsonNode node) {
        return Arrays.stream(node.asString("").toLowerCase(Locale.ROOT).split("\\|"))
                .map(String::trim)
                .filter(value -> !value.isEmpty())
                .toList();
    }

    List<String> problems(List<ExtractedRecipe> actual) {
        List<String> problems = new ArrayList<>();
        if (actual.size() != recipes.size()) {
            problems.add("Expected " + recipes.size() + " recipes, got " + actual.size());
        }
        for (int index = 0; index < Math.min(actual.size(), recipes.size()); index++) {
            problems.addAll(problems(recipes.get(index), actual.get(index)));
        }
        return problems;
    }

    private static List<String> problems(RecipeExpectation expected, ExtractedRecipe recipe) {
        List<String> problems = new ArrayList<>();
        String prefix = recipe.name() + ": ";
        if (expected.portions() != null && recipe.portions() != expected.portions()) {
            problems.add(prefix + "portions " + RecipeImportBenchmark.number(recipe.portions()) + ", expected "
                    + RecipeImportBenchmark.number(expected.portions()));
        }
        if (recipe.steps().size() < expected.minSteps()) {
            problems.add(prefix + recipe.steps().size() + " steps, expected at least " + expected.minSteps());
        }
        String steps = recipe.steps().stream().map(RecipeStep::text).collect(Collectors.joining(" "))
                .toLowerCase(Locale.ROOT);
        for (String text : expected.stepsContain()) {
            if (!steps.contains(text)) {
                problems.add(prefix + "steps do not mention \"" + text + "\"");
            }
        }
        List<ExtractedIngredient> left = new ArrayList<>(recipe.ingredients());
        for (IngredientExpectation ingredient : expected.ingredients()) {
            ExtractedIngredient found = left.stream()
                    .filter(candidate -> matches(ingredient, candidate) && ingredient.section() != null
                            && sectionMatches(ingredient.section(), candidate.section()))
                    .findFirst()
                    .or(() -> left.stream().filter(candidate -> matches(ingredient, candidate)).findFirst())
                    .orElse(null);
            if (found == null) {
                problems.add(prefix + "missing " + ingredient.label());
                continue;
            }
            left.remove(found);
            problems.addAll(problems(prefix, ingredient, found));
        }
        if (expected.ingredients().stream().allMatch(ingredient -> ingredient.section() == null)) {
            List<String> invented = recipe.ingredients().stream().map(ExtractedIngredient::section)
                    .filter(Objects::nonNull).distinct().toList();
            if (!invented.isEmpty()) {
                problems.add(prefix + "has sections " + String.join(", ", invented) + ", expected none");
            }
        }
        return problems;
    }

    private static boolean matches(IngredientExpectation expected, ExtractedIngredient ingredient) {
        String text = (ingredient.name() + " " + ingredient.search()).toLowerCase(Locale.ROOT);
        return expected.match().stream().anyMatch(text::contains);
    }

    private static List<String> problems(String prefix, IngredientExpectation expected, ExtractedIngredient found) {
        List<String> problems = new ArrayList<>();
        String label = prefix + expected.label();
        if (expected.minGrams() != null) {
            Double weight = weight(found);
            if (weight == null) {
                problems.add(label + " has no weight");
            } else if (weight < expected.minGrams() || weight > expected.maxGrams()) {
                problems.add(label + " weighs " + RecipeImportBenchmark.number(weight) + " g, expected "
                        + RecipeImportBenchmark.number(expected.minGrams()) + "-"
                        + RecipeImportBenchmark.number(expected.maxGrams()));
            }
        }
        if (expected.unit() != null && (!expected.unit().equals(found.unit())
                || expected.amount() != null && expected.amount() != found.amount())) {
            problems.add(label + " is " + RecipeImportBenchmark.number(found.amount()) + " " + found.unit()
                    + ", expected " + (expected.amount() == null ? "" : RecipeImportBenchmark.number(expected.amount()) + " ")
                    + expected.unit());
        }
        if (expected.section() != null && !sectionMatches(expected.section(), found.section())) {
            problems.add(label + " is in section " + (found.section() == null ? "none" : "\"" + found.section() + "\"")
                    + ", expected " + (expected.section().isEmpty() ? "none" : expected.section().getFirst()));
        }
        String search = found.search().toLowerCase(Locale.ROOT);
        if (!expected.search().isEmpty() && expected.search().stream().noneMatch(search::contains)) {
            problems.add(label + " searches for \"" + found.search() + "\", expected " + expected.search().getFirst());
        }
        return problems;
    }

    private static boolean sectionMatches(List<String> expected, String section) {
        if (expected.isEmpty() || section == null) {
            return expected.isEmpty() && section == null;
        }
        String name = section.toLowerCase(Locale.ROOT);
        return expected.stream().anyMatch(name::contains);
    }

    static Double weight(ExtractedIngredient ingredient) {
        if ("g".equals(ingredient.unit()) || "ml".equals(ingredient.unit())) {
            return ingredient.amount();
        }
        return ingredient.grams();
    }
}
