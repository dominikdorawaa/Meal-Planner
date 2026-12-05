package com.calendories.server.recipe;

import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class IngredientSectionsTest {

    private static RecipeIngredient ingredient(String section) {
        RecipeIngredient ingredient = new RecipeIngredient();
        ingredient.setSection(section);
        return ingredient;
    }

    private static List<RecipeIngredient> ingredients(String... sections) {
        return Arrays.stream(sections).map(IngredientSectionsTest::ingredient).toList();
    }

    @Test
    void numbersIngredientsInTheOrderTheyWereSent() {
        List<RecipeIngredient> list = ingredients(null, null, null);

        IngredientSections.arrange(list);

        assertThat(list).extracting(RecipeIngredient::getPosition).containsExactly(0, 1, 2);
    }

    @Test
    void keepsTrimmedSectionsWhenThereAreAtLeastTwo() {
        List<RecipeIngredient> list = ingredients(" Marynata ", "Marynata", "Sos");

        IngredientSections.arrange(list);

        assertThat(list).extracting(RecipeIngredient::getSection).containsExactly("Marynata", "Marynata", "Sos");
    }

    @Test
    void dropsTheOnlySectionSoTheRecipeIsAPlainList() {
        List<RecipeIngredient> list = ingredients("Sos", "  ", null);

        IngredientSections.arrange(list);

        assertThat(list).extracting(RecipeIngredient::getSection).containsOnlyNulls();
    }

    @Test
    void shortensTooLongSectionNames() {
        List<RecipeIngredient> list = ingredients("a".repeat(100), "Sos");

        IngredientSections.arrange(list);

        assertThat(list.get(0).getSection()).hasSize(IngredientSections.MAX_LENGTH);
    }
}
