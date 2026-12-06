package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeStep;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BenchmarkExpectationTest {

    private static final String EXPECTED = """
            {"recipes": [{"portions": 4, "min_steps": 2, "steps_contain": ["170"], "ingredients": [
              {"match": "mąk|maka", "grams": [490, 510], "unit": "g", "search": "mąka"},
              {"match": "jaj", "amount": 2, "unit": "piece"},
              {"match": "sól", "grams": [0.1, 10]},
              {"match": "masł", "grams": [40, 60]},
              {"match": "cukier", "grams": [100, 200]}
            ]}]}
            """;

    private static ExtractedIngredient ingredient(String name, String search, double amount, String unit, Double grams) {
        return new ExtractedIngredient(name, search, amount, unit, grams);
    }

    private static ExtractedRecipe recipe(double portions, List<String> steps, ExtractedIngredient... ingredients) {
        return new ExtractedRecipe("Ciasto", portions, 0, null, null, null, null, List.of(ingredients),
                steps.stream().map(RecipeStep::fromText).toList(), 0);
    }

    @Test
    void acceptsRecipeThatMatchesEveryExpectation() {
        BenchmarkExpectation expectation = BenchmarkExpectation.parse(EXPECTED);

        List<String> problems = expectation.problems(List.of(recipe(4, List.of("Wymieszaj.", "Piecz w 170°C."),
                ingredient("Mąka pszenna", "mąka pszenna", 500, "g", 500.0),
                ingredient("Jajka", "jajko", 2, "piece", 110.0),
                ingredient("Sól", "sól", 1, "pinch", 1.0),
                ingredient("Masło", "masło", 50, "g", null),
                ingredient("Cukier", "cukier", 1, "cup", 150.0))));

        assertThat(problems).isEmpty();
    }

    @Test
    void reportsEveryKindOfMistake() {
        BenchmarkExpectation expectation = BenchmarkExpectation.parse(EXPECTED);

        List<String> problems = expectation.problems(List.of(recipe(1, List.of("Piecz w 180°C."),
                ingredient("Mąka", "flour", 2.3, "cup", 280.0),
                ingredient("Jajka", "jajko", 3, "piece", 165.0),
                ingredient("Sól", "sól", 100, "g", null),
                ingredient("Masło", "masło", 1, "tbsp", null))));

        assertThat(problems).containsExactly(
                "Ciasto: portions 1, expected 4",
                "Ciasto: 1 steps, expected at least 2",
                "Ciasto: steps do not mention \"170\"",
                "Ciasto: mąk weighs 280 g, expected 490-510",
                "Ciasto: mąk is 2.3 cup, expected g",
                "Ciasto: mąk searches for \"flour\", expected mąka",
                "Ciasto: jaj is 3 piece, expected 2 piece",
                "Ciasto: sól weighs 100 g, expected 0.1-10",
                "Ciasto: masł has no weight",
                "Ciasto: missing cukier");
    }

    @Test
    void comparesTheNumberOfRecipes() {
        BenchmarkExpectation none = BenchmarkExpectation.parse("{\"recipes\": []}");
        BenchmarkExpectation one = BenchmarkExpectation.parse(EXPECTED);

        assertThat(none.problems(List.of())).isEmpty();
        assertThat(none.problems(List.of(recipe(1, List.of("Krok."), ingredient("Mleko", "mleko", 1, "g", 1.0)))))
                .containsExactly("Expected 0 recipes, got 1");
        assertThat(one.problems(List.of())).containsExactly("Expected 1 recipes, got 0");
    }

    @Test
    void readsOptionalFieldsAndDefaults() {
        BenchmarkExpectation expectation = BenchmarkExpectation.parse("""
                {"recipes": [{"ingredients": [{"match": " Sól | | sol "}]}]}
                """);

        BenchmarkExpectation.RecipeExpectation recipe = expectation.recipes().getFirst();
        assertThat(recipe.portions()).isNull();
        assertThat(recipe.minSteps()).isEqualTo(1);
        assertThat(recipe.stepsContain()).isEmpty();
        BenchmarkExpectation.IngredientExpectation ingredient = recipe.ingredients().getFirst();
        assertThat(ingredient.match()).containsExactly("sól", "sol");
        assertThat(ingredient.minGrams()).isNull();
        assertThat(ingredient.unit()).isNull();
        assertThat(ingredient.search()).isEmpty();
        assertThat(expectation.problems(List.of(recipe(1, List.of("Krok."), ingredient("Sól", "sól", 9, "kg", null)))))
                .isEmpty();
    }

    @Test
    void measuresWeightFromGramsOrMillilitres() {
        assertThat(BenchmarkExpectation.weight(ingredient("Mleko", "mleko", 250, "ml", 255.0))).isEqualTo(250.0);
        assertThat(BenchmarkExpectation.weight(ingredient("Cukier", "cukier", 1, "cup", 200.0))).isEqualTo(200.0);
        assertThat(BenchmarkExpectation.weight(ingredient("Sól", "sól", 1, "pinch", null))).isNull();
    }

    @Test
    void rejectsBrokenExpectations() {
        assertThatThrownBy(() -> BenchmarkExpectation.parse("not json")).hasMessageContaining("Invalid expected.json");
        assertThatThrownBy(() -> BenchmarkExpectation.parse("{}")).hasMessageContaining("recipes list");
        assertThatThrownBy(() -> BenchmarkExpectation.parse("{\"recipes\": [{\"ingredients\": [{\"match\": \" | \"}]}]}"))
                .hasMessageContaining("needs a match");
    }

    @Test
    void checksSectionsWhenTheCaseExpectsThem() {
        BenchmarkExpectation expectation = BenchmarkExpectation.parse("""
                {"recipes": [{"ingredients": [
                  {"match": "jaj", "section": "biszkopt|ciasto"},
                  {"match": "śmietan", "section": "krem"},
                  {"match": "kurczak", "section": ""},
                  {"match": "sól"}
                ]}]}
                """);
        ExtractedRecipe correct = recipe(1, List.of("a"),
                new ExtractedIngredient("Jajka", "jajko", 4, "piece", 200.0, "Biszkopt"),
                new ExtractedIngredient("Śmietanka", "śmietanka", 500, "ml", 500.0, "Krem"),
                new ExtractedIngredient("Kurczak", "kurczak", 500, "g", 500.0, null),
                new ExtractedIngredient("Sól", "sól", 1, "pinch", 1.0, "Krem"));
        ExtractedRecipe wrong = recipe(1, List.of("a"),
                new ExtractedIngredient("Jajka", "jajko", 4, "piece", 200.0, null),
                new ExtractedIngredient("Śmietanka", "śmietanka", 500, "ml", 500.0, "Poncz"),
                new ExtractedIngredient("Kurczak", "kurczak", 500, "g", 500.0, "Mięso"),
                new ExtractedIngredient("Sól", "sól", 1, "pinch", 1.0));

        assertThat(expectation.problems(List.of(correct))).isEmpty();
        assertThat(expectation.problems(List.of(wrong))).containsExactly(
                "Ciasto: jaj is in section none, expected biszkopt",
                "Ciasto: śmietan is in section \"Poncz\", expected krem",
                "Ciasto: kurczak is in section \"Mięso\", expected none");
    }

    @Test
    void reportsInventedSectionsWhenTheCaseExpectsNone() {
        BenchmarkExpectation expectation = BenchmarkExpectation.parse("""
                {"recipes": [{"ingredients": [{"match": "jaj"}]}]}
                """);
        ExtractedRecipe invented = recipe(1, List.of("a"),
                new ExtractedIngredient("Jajka", "jajko", 4, "piece", 200.0, "Ciasto"),
                new ExtractedIngredient("Sól", "sól", 1, "pinch", 1.0, "Przyprawy"),
                new ExtractedIngredient("Pieprz", "pieprz", 1, "pinch", 1.0, "Przyprawy"));

        assertThat(expectation.problems(List.of(invented)))
                .containsExactly("Ciasto: has sections Ciasto, Przyprawy, expected none");
    }

    @Test
    void matchesRepeatedIngredientsByTheirExpectedSection() {
        BenchmarkExpectation expectation = BenchmarkExpectation.parse("""
                {"recipes": [{"ingredients": [
                  {"match": "cukier", "grams": [20, 40], "section": "krem"},
                  {"match": "cukier", "grams": [100, 200], "section": "ciasto"}
                ]}]}
                """);
        ExtractedRecipe recipe = recipe(1, List.of("a"),
                new ExtractedIngredient("Cukier", "cukier", 150, "g", 150.0, "Ciasto"),
                new ExtractedIngredient("Cukier", "cukier", 30, "g", 30.0, "Krem"));

        assertThat(expectation.problems(List.of(recipe))).isEmpty();
    }
}
