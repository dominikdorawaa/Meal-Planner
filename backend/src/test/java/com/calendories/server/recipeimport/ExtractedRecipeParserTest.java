package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeStep;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

class ExtractedRecipeParserTest {

    @Test
    void readsRecipeWrappedInMarkdownFence() {
        String content = """
                ```json
                {"recipes": [{"name": " Omlet ", "portions": 2, "prep_time": 15, "dish_photo": 2,
                  "ingredients": [{"name": "Jajka", "search": "jajko", "amount": 3, "unit": "piece", "grams": 150}],
                  "steps": [{"name": "Start", "text": "Roztrzep jajka."}, "Smaż 5 minut."]}]}
                ```
                """;

        List<ExtractedRecipe> recipes = ExtractedRecipeParser.parse(content);

        assertThat(recipes).singleElement().satisfies(recipe -> {
            assertThat(recipe.name()).isEqualTo("Omlet");
            assertThat(recipe.portions()).isEqualTo(2);
            assertThat(recipe.prepTime()).isEqualTo(15);
            assertThat(recipe.dishPhoto()).isEqualTo(2);
            assertThat(recipe.ingredients()).containsExactly(new ExtractedIngredient("Jajka", "jajko", 3, "piece", 150.0));
            assertThat(recipe.steps()).containsExactly(new RecipeStep("Start", "Roztrzep jajka."),
                    new RecipeStep(null, "Smaż 5 minut."));
        });
    }

    @Test
    void fallsBackToGramsWhenUnitIsUnknownOrAmountMissing() {
        String content = """
                {"recipes": [{"name": "Ciasto", "ingredients": [
                  {"name": "Mąka", "amount": "1,5", "unit": "szklanka", "grams": 240},
                  {"name": "Cukier", "unit": "tbsp", "grams": "abc"},
                  {"name": "Sól", "search": "", "amount": 1, "unit": "PINCH"},
                  {"name": "", "amount": 1, "unit": "g"},
                  {"name": "Woda", "amount": -1, "unit": "ml", "grams": 99999}
                ]}]}
                """;

        List<ExtractedIngredient> ingredients = ExtractedRecipeParser.parse(content).getFirst().ingredients();

        assertThat(ingredients)
                .extracting(ExtractedIngredient::name, ExtractedIngredient::search, ExtractedIngredient::amount,
                        ExtractedIngredient::unit, ExtractedIngredient::grams)
                .containsExactly(
                        tuple("Mąka", "Mąka", 240.0, "g", 240.0),
                        tuple("Cukier", "Cukier", 100.0, "g", null),
                        tuple("Sól", "Sól", 1.0, "pinch", null),
                        tuple("Woda", "Woda", 5000.0, "g", 5000.0));
    }

    @Test
    void usesDefaultsAndRoundsPortionsToHalves() {
        String content = """
                {"recipes": [{"name": "Zupa", "portions": 2.3, "prep_time": "abc",
                  "ingredients": [{"name": "Woda", "amount": 1, "unit": "ml"}], "steps": [{"text": " "}, 5]}]}
                """;

        ExtractedRecipe recipe = ExtractedRecipeParser.parse(content).getFirst();

        assertThat(recipe.portions()).isEqualTo(2.5);
        assertThat(recipe.prepTime()).isZero();
        assertThat(recipe.dishPhoto()).isZero();
        assertThat(recipe.steps()).isEmpty();
    }

    @Test
    void readsDishPhotoNumberAndOlderFlag() {
        String content = """
                {"recipes": [
                  {"name": "A", "dish_photo": true, "ingredients": [{"name": "Woda", "amount": 1, "unit": "ml"}]},
                  {"name": "B", "dish_photo": false, "ingredients": [{"name": "Woda", "amount": 1, "unit": "ml"}]},
                  {"name": "C", "dish_photo": -1, "ingredients": [{"name": "Woda", "amount": 1, "unit": "ml"}]},
                  {"name": "D", "dish_photo": 1.5, "ingredients": [{"name": "Woda", "amount": 1, "unit": "ml"}]},
                  {"name": "E", "dish_photo": "1", "ingredients": [{"name": "Woda", "amount": 1, "unit": "ml"}]}
                ]}
                """;

        assertThat(ExtractedRecipeParser.parse(content)).extracting(ExtractedRecipe::dishPhoto)
                .containsExactly(1, 0, 0, 0, 0);
    }

    @Test
    void capsPortionsAtTheRecipeFormLimit() {
        String content = "{\"recipes\": [{\"name\": \"Bigos\", \"portions\": 80, \"ingredients\": [{\"name\": \"Woda\", \"amount\": 1, \"unit\": \"ml\"}]}]}";

        assertThat(ExtractedRecipeParser.parse(content).getFirst().portions()).isEqualTo(50);
    }

    @Test
    void defaultsToOnePortionWhenMissing() {
        String content = "{\"recipes\": [{\"name\": \"Zupa\", \"ingredients\": [{\"name\": \"Woda\", \"amount\": 1, \"unit\": \"ml\"}]}]}";

        assertThat(ExtractedRecipeParser.parse(content).getFirst().portions()).isEqualTo(1);
    }

    @Test
    void skipsRecipesWithoutNameOrIngredients() {
        String content = """
                {"recipes": [{"name": "", "ingredients": [{"name": "Woda", "amount": 1, "unit": "ml"}]},
                  {"name": "Pusty", "ingredients": []}]}
                """;

        assertThat(ExtractedRecipeParser.parse(content)).isEmpty();
    }

    @Test
    void returnsNoRecipesForEmptyList() {
        assertThat(ExtractedRecipeParser.parse("{\"recipes\": []}")).isEmpty();
        assertThat(ExtractedRecipeParser.parse("{}")).isEmpty();
    }

    @Test
    void limitsRecipesIngredientsStepsAndTextLength() {
        String longName = "a".repeat(300);
        StringBuilder ingredients = new StringBuilder();
        for (int i = 0; i < ExtractedRecipeParser.MAX_INGREDIENTS + 5; i++) {
            ingredients.append(i == 0 ? "" : ",").append("{\"name\": \"I").append(i).append("\", \"amount\": 1, \"unit\": \"g\"}");
        }
        StringBuilder steps = new StringBuilder();
        for (int i = 0; i < ExtractedRecipeParser.MAX_STEPS + 5; i++) {
            steps.append(i == 0 ? "" : ",").append("\"Krok ").append(i).append("\"");
        }
        String recipe = "{\"name\": \"" + longName + "\", \"ingredients\": [" + ingredients + "], \"steps\": [" + steps + "]}";
        StringBuilder recipes = new StringBuilder();
        for (int i = 0; i < ExtractedRecipeParser.MAX_RECIPES + 2; i++) {
            recipes.append(i == 0 ? "" : ",").append(recipe);
        }

        List<ExtractedRecipe> parsed = ExtractedRecipeParser.parse("{\"recipes\": [" + recipes + "]}");

        assertThat(parsed).hasSize(ExtractedRecipeParser.MAX_RECIPES);
        assertThat(parsed.getFirst().name()).hasSize(ExtractedRecipeParser.MAX_NAME_LENGTH);
        assertThat(parsed.getFirst().ingredients()).hasSize(ExtractedRecipeParser.MAX_INGREDIENTS);
        assertThat(parsed.getFirst().steps()).hasSize(ExtractedRecipeParser.MAX_STEPS);
    }

    @Test
    void rejectsAnswerWithoutJson() {
        assertThatThrownBy(() -> ExtractedRecipeParser.parse("Sorry, I cannot help."))
                .isInstanceOfSatisfying(RecipeReaderException.class,
                        exception -> assertThat(exception.reason()).isEqualTo(RecipeReaderException.Reason.FAILED));
        assertThatThrownBy(() -> ExtractedRecipeParser.parse(null)).isInstanceOf(RecipeReaderException.class);
        assertThatThrownBy(() -> ExtractedRecipeParser.parse("} broken {")).isInstanceOf(RecipeReaderException.class);
    }

    @Test
    void rejectsBrokenJson() {
        assertThatThrownBy(() -> ExtractedRecipeParser.parse("{\"recipes\": [}"))
                .isInstanceOfSatisfying(RecipeReaderException.class,
                        exception -> assertThat(exception.reason()).isEqualTo(RecipeReaderException.Reason.FAILED));
    }
}
