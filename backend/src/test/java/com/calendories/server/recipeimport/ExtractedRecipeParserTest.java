package com.calendories.server.recipeimport;

import com.calendories.server.recipe.CookingAppliance;
import com.calendories.server.recipe.IngredientSections;
import com.calendories.server.recipe.OvenMode;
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
                  "oven_temperature": "180", "oven_time": "24.6", "oven_mode": " fan ", "appliance": "oven",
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
            assertThat(recipe.ovenTemperature()).isEqualTo(180);
            assertThat(recipe.ovenTime()).isEqualTo(25);
            assertThat(recipe.ovenMode()).isEqualTo(OvenMode.FAN);
            assertThat(recipe.appliance()).isEqualTo(CookingAppliance.OVEN);
            assertThat(recipe.ingredients()).containsExactly(new ExtractedIngredient("Jajka", "jajko", 3, "piece", 150.0));
            assertThat(recipe.steps()).containsExactly(new RecipeStep("Start", "Roztrzep jajka."),
                    new RecipeStep(null, "Smaż 5 minut."));
        });
    }

    @Test
    void fallsBackWhenUnitIsUnknownOrAmountMissing() {
        String content = """
                {"recipes": [{"name": "Ciasto", "ingredients": [
                  {"name": "Mąka", "amount": "1,5", "unit": "garnek", "grams": 240},
                  {"name": "Cukier", "unit": "tbsp", "grams": "abc"},
                  {"name": "Sól", "search": "", "amount": 1, "unit": "PINCH"},
                  {"name": "", "amount": 1, "unit": "g"},
                  {"name": "Woda", "amount": -1, "unit": "ml", "grams": 99999},
                  {"name": "Bazylia", "amount": 3, "unit": "garści", "grams": 0},
                  {"name": "Pieprz", "amount": 0, "unit": "do smaku", "grams": 0},
                  {"name": "Śmietana", "amount": 0, "unit": "cup"}
                ]}]}
                """;

        List<ExtractedIngredient> ingredients = ExtractedRecipeParser.parse(content).getFirst().ingredients();

        assertThat(ingredients)
                .extracting(ExtractedIngredient::name, ExtractedIngredient::search, ExtractedIngredient::amount,
                        ExtractedIngredient::unit, ExtractedIngredient::grams)
                .containsExactly(
                        tuple("Mąka", "Mąka", 240.0, "g", 240.0),
                        tuple("Cukier", "Cukier", 1.0, "tbsp", null),
                        tuple("Sól", "Sól", 1.0, "pinch", null),
                        tuple("Woda", "Woda", 5000.0, "g", 5000.0),
                        tuple("Bazylia", "Bazylia", 3.0, "piece", null),
                        tuple("Pieprz", "Pieprz", 1.0, "pinch", null),
                        tuple("Śmietana", "Śmietana", 1.0, "cup", null));
    }

    @Test
    void readsPolishAndPluralUnitNames() {
        String content = """
                {"recipes": [{"name": "Naleśniki", "ingredients": [
                  {"name": "Mąka", "amount": 1, "unit": "Szklanka", "grams": 140},
                  {"name": "Olej", "amount": 2, "unit": "łyżki"},
                  {"name": "Cynamon", "amount": 1, "unit": "łyżeczka"},
                  {"name": "Sól", "amount": 1, "unit": "szczypta"},
                  {"name": "Czosnek", "amount": 2, "unit": "ząbki"},
                  {"name": "Szynka", "amount": 3, "unit": "plastry"},
                  {"name": "Jajka", "amount": 2, "unit": "szt."},
                  {"name": "Mleko", "amount": 2, "unit": "cups"},
                  {"name": "Masło", "amount": 50, "unit": "grams"}
                ]}]}
                """;

        List<ExtractedIngredient> ingredients = ExtractedRecipeParser.parse(content).getFirst().ingredients();

        assertThat(ingredients)
                .extracting(ExtractedIngredient::amount, ExtractedIngredient::unit)
                .containsExactly(tuple(1.0, "cup"), tuple(2.0, "tbsp"), tuple(1.0, "tsp"), tuple(1.0, "pinch"),
                        tuple(2.0, "clove"), tuple(3.0, "slice"), tuple(2.0, "piece"), tuple(2.0, "cup"),
                        tuple(50.0, "g"));
    }

    @Test
    void convertsKilogramsAndLitresAndTrustsWeightWhenGramsDisagree() {
        String content = """
                {"recipes": [{"name": "Zupa", "ingredients": [
                  {"name": "Ziemniaki", "amount": 1.5, "unit": "kg"},
                  {"name": "Woda", "amount": 2, "unit": "l", "grams": 2000},
                  {"name": "Mięso", "amount": 50, "unit": "dag"},
                  {"name": "Marchew", "amount": 1, "unit": "g", "grams": 1000},
                  {"name": "Bulion", "amount": 0.5, "unit": "ml", "grams": 500},
                  {"name": "Sól", "amount": 5, "unit": "g", "grams": 6},
                  {"name": "Masło", "amount": 0.25, "unit": "kg"},
                  {"name": "Drożdże", "amount": 0.007, "unit": "kg"},
                  {"name": "Szczypta", "amount": 0.01, "unit": "g"},
                  {"name": "Bazylia", "amount": 3, "unit": "g", "grams": 15},
                  {"name": "mleko", "amount": 250, "unit": "ml", "grams": 258}
                ]}]}
                """;

        List<ExtractedIngredient> ingredients = ExtractedRecipeParser.parse(content).getFirst().ingredients();

        assertThat(ingredients)
                .extracting(ExtractedIngredient::amount, ExtractedIngredient::unit)
                .containsExactly(tuple(1500.0, "g"), tuple(2000.0, "ml"), tuple(500.0, "g"), tuple(1000.0, "g"),
                        tuple(500.0, "ml"), tuple(5.0, "g"), tuple(250.0, "g"), tuple(7.0, "g"), tuple(0.1, "g"),
                        tuple(15.0, "g"), tuple(250.0, "ml"));
        assertThat(ingredients.getLast().name()).isEqualTo("Mleko");
    }

    @Test
    void dropsOvenModeForAirFryerRecipes() {
        String content = """
                {"recipes": [{"name": "Frytki", "oven_temperature": 200, "oven_mode": "FAN", "appliance": "AIR_FRYER",
                  "ingredients": [{"name": "Ziemniaki", "amount": 500, "unit": "g"}]}]}
                """;

        ExtractedRecipe recipe = ExtractedRecipeParser.parse(content).getFirst();

        assertThat(recipe.appliance()).isEqualTo(CookingAppliance.AIR_FRYER);
        assertThat(recipe.ovenTemperature()).isEqualTo(200);
        assertThat(recipe.ovenMode()).isNull();
    }

    @Test
    void usesDefaultsAndRoundsPortionsToHalves() {
        String content = """
                {"recipes": [{"name": "Zupa", "portions": 2.3, "prep_time": "abc", "oven_temperature": 0,
                  "oven_time": -5, "oven_mode": "microwave",
                  "ingredients": [{"name": "Woda", "amount": 1, "unit": "ml"}], "steps": [{"text": " "}, 5]}]}
                """;

        ExtractedRecipe recipe = ExtractedRecipeParser.parse(content).getFirst();

        assertThat(recipe.portions()).isEqualTo(2.5);
        assertThat(recipe.prepTime()).isZero();
        assertThat(recipe.ovenTemperature()).isNull();
        assertThat(recipe.ovenTime()).isNull();
        assertThat(recipe.ovenMode()).isNull();
        assertThat(recipe.appliance()).isNull();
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

    @Test
    void groupsIngredientsBySourceSectionsInOrderOfFirstAppearance() {
        String content = """
                {"recipes": [{"name": "Tort", "ingredients": [
                  {"name": "Jajka", "amount": 4, "unit": "piece", "section": "BISZKOPT:"},
                  {"name": "Śmietanka", "amount": 500, "unit": "ml", "section": " krem "},
                  {"name": "Mąka", "amount": 120, "unit": "g", "section": "Biszkopt"},
                  {"name": "Mascarpone", "amount": 250, "unit": "g", "section": "Krem"},
                  {"name": "Sos BBQ", "amount": 50, "unit": "ml", "section": "- Sos BBQ -"}
                ]}]}
                """;

        List<ExtractedIngredient> ingredients = ExtractedRecipeParser.parse(content).getFirst().ingredients();

        assertThat(ingredients).extracting(ExtractedIngredient::name, ExtractedIngredient::section).containsExactly(
                tuple("Jajka", "Biszkopt"),
                tuple("Mąka", "Biszkopt"),
                tuple("Śmietanka", "Krem"),
                tuple("Mascarpone", "Krem"),
                tuple("Sos BBQ", "Sos BBQ"));
    }

    @Test
    void keepsIngredientsWithoutHeadingAsUnnamedGroupNextToSections() {
        String content = """
                {"recipes": [{"name": "Kurczak", "ingredients": [
                  {"name": "Kurczak", "amount": 500, "unit": "g", "section": ""},
                  {"name": "Jogurt", "amount": 150, "unit": "g", "section": "Sos"},
                  {"name": "Sól", "amount": 1, "unit": "pinch"},
                  {"name": "Czosnek", "amount": 2, "unit": "clove", "section": "Sos"}
                ]}]}
                """;

        List<ExtractedIngredient> ingredients = ExtractedRecipeParser.parse(content).getFirst().ingredients();

        assertThat(ingredients).extracting(ExtractedIngredient::name, ExtractedIngredient::section).containsExactly(
                tuple("Kurczak", null),
                tuple("Sól", null),
                tuple("Jogurt", "Sos"),
                tuple("Czosnek", "Sos"));
    }

    @Test
    void dropsSectionsWhenSourceHasFewerThanTwoGroups() {
        String single = """
                {"recipes": [{"name": "Sos", "ingredients": [
                  {"name": "Jogurt", "amount": 150, "unit": "g", "section": "Sos"},
                  {"name": "Czosnek", "amount": 2, "unit": "clove", "section": "sos:"}
                ]}]}
                """;
        String none = """
                {"recipes": [{"name": "Sos", "ingredients": [
                  {"name": "Jogurt", "amount": 150, "unit": "g", "section": 5},
                  {"name": "Czosnek", "amount": 2, "unit": "clove", "section": " : "}
                ]}]}
                """;

        assertThat(ExtractedRecipeParser.parse(single).getFirst().ingredients())
                .extracting(ExtractedIngredient::section).containsOnlyNulls();
        assertThat(ExtractedRecipeParser.parse(none).getFirst().ingredients())
                .extracting(ExtractedIngredient::section).containsOnlyNulls();
    }

    @Test
    void shortensLongSectionNames() {
        String content = """
                {"recipes": [{"name": "Tort", "ingredients": [
                  {"name": "Jajka", "amount": 4, "unit": "piece", "section": "%s"},
                  {"name": "Mąka", "amount": 120, "unit": "g", "section": "Krem"}
                ]}]}
                """.formatted("a".repeat(100));

        assertThat(ExtractedRecipeParser.parse(content).getFirst().ingredients().getFirst().section())
                .hasSize(IngredientSections.MAX_LENGTH).startsWith("Aaa");
    }

    @Test
    void keepsOtherFoodsTheSourceAllowsForAnIngredient() {
        String content = """
                {"recipes": [{"name": "Bowl", "ingredients": [
                  {"name": "Ryż", "search": "ryż", "amount": 100, "unit": "g", "alternatives": [
                    {"name": "kasza jaglana", "search": "kasza jaglana"}, "Komosa ryżowa", {"name": "ryż"},
                    {"name": " "}, {"name": "Kasza Jaglana"}, {"name": "Bulgur"}]},
                  {"name": "Sól", "amount": 1, "unit": "pinch"}
                ]}]}
                """;

        List<ExtractedIngredient> ingredients = ExtractedRecipeParser.parse(content).getFirst().ingredients();

        assertThat(ingredients.getFirst().alternatives()).containsExactly(
                new ExtractedIngredient.Alternative("Kasza jaglana", "kasza jaglana"),
                new ExtractedIngredient.Alternative("Komosa ryżowa", "Komosa ryżowa"));
        assertThat(ingredients.getLast().alternatives()).isEmpty();
    }

    @Test
    void keepsTheOwnAmountOfAnotherFood() {
        String content = """
                {"recipes": [{"name": "Ciasto", "ingredients": [
                  {"name": "Masło", "amount": 100, "unit": "g", "grams": 100, "alternatives": [
                    {"name": "Olej kokosowy", "amount": 80, "unit": "gram", "grams": 80},
                    {"name": "Margaryna", "amount": "0,1", "unit": "kg"}]},
                  {"name": "Mleko", "amount": 200, "unit": "ml", "alternatives": [{"name": "Woda", "grams": 150}]}
                ]}]}
                """;

        List<ExtractedIngredient> ingredients = ExtractedRecipeParser.parse(content).getFirst().ingredients();

        assertThat(ingredients.getFirst().alternatives()).containsExactly(
                new ExtractedIngredient.Alternative("Olej kokosowy", "Olej kokosowy", 80.0, "g", 80.0),
                new ExtractedIngredient.Alternative("Margaryna", "Margaryna", 100.0, "g", null));
        assertThat(ingredients.getLast().alternatives()).containsExactly(
                new ExtractedIngredient.Alternative("Woda", "Woda", 150.0, "g", 150.0));
    }

    @Test
    void keepsAlternativesWhenGroupingIntoSections() {
        String content = """
                {"recipes": [{"name": "Bowl", "ingredients": [
                  {"name": "Ryż", "amount": 100, "unit": "g", "section": "Baza", "alternatives": [{"name": "Kasza"}]},
                  {"name": "Sos sojowy", "amount": 20, "unit": "ml", "section": "Sos"}
                ]}]}
                """;

        ExtractedIngredient rice = ExtractedRecipeParser.parse(content).getFirst().ingredients().getFirst();

        assertThat(rice.section()).isEqualTo("Baza");
        assertThat(rice.alternatives()).containsExactly(new ExtractedIngredient.Alternative("Kasza", "Kasza"));
    }
}
