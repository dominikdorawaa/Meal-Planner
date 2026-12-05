package com.calendories.server.recipe;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class IngredientNamesTest {

    @Test
    void startsEveryNameWithACapitalLetter() {
        assertThat(IngredientNames.capitalize("mleko 3,2%")).isEqualTo("Mleko 3,2%");
        assertThat(IngredientNames.capitalize("żółtko")).isEqualTo("Żółtko");
        assertThat(IngredientNames.capitalize("Mąka pszenna")).isEqualTo("Mąka pszenna");
        assertThat(IngredientNames.capitalize("oLIWA")).isEqualTo("OLIWA");
    }

    @Test
    void leavesNamesWithoutALeadingLetterAlone() {
        assertThat(IngredientNames.capitalize("2 jajka")).isEqualTo("2 jajka");
        assertThat(IngredientNames.capitalize("")).isEmpty();
        assertThat(IngredientNames.capitalize(null)).isNull();
    }
}
