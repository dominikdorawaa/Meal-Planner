package com.calendories.server.recipeimport;

import com.calendories.server.product.Product;
import com.calendories.server.product.ProductFilters;
import com.calendories.server.product.ProductPage;
import com.calendories.server.product.ProductService;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class IngredientMatcherTest {

    private static final String EMAIL = "cook@example.com";

    private final ProductService productService = mock(ProductService.class);
    private final IngredientMatcher matcher = new IngredientMatcher(productService);

    private void found(String query, Product... products) {
        when(productService.search(eq(query), any(ProductFilters.class), eq(0), anyInt(), eq(EMAIL)))
                .thenReturn(new ProductPage(List.of(products), 0, 1, false));
    }

    private static Product product(String name, String unit) {
        Product product = new Product();
        product.setName(name);
        product.setUnit(unit);
        return product;
    }

    @Test
    void keepsAmountWithoutProductWhenNothingIsFound() {
        found("gochujang");

        ImportedIngredient ingredient = matcher.match(new ExtractedIngredient("Pasta gochujang", "gochujang", 2, "tbsp", 36.0), EMAIL);

        assertThat(ingredient).isEqualTo(new ImportedIngredient("Pasta gochujang", 2, "tbsp", null));
    }

    @Test
    void keepsUnitThatTheProductSupports() {
        Product flour = product("Mąka pszenna", "100g");
        found("mąka", flour);

        ImportedIngredient ingredient = matcher.match(new ExtractedIngredient("Mąka", "mąka", 250, "g", 250.0), EMAIL);

        assertThat(ingredient).isEqualTo(new ImportedIngredient("Mąka", 250, "g", flour));
    }

    @Test
    void usesEstimatedGramsWhenProductHasNoSuchMeasure() {
        Product butter = product("Masło", "100g");
        found("masło", butter);

        ImportedIngredient ingredient = matcher.match(new ExtractedIngredient("Masło", "masło", 2, "slice", 20.0), EMAIL);

        assertThat(ingredient).isEqualTo(new ImportedIngredient("Masło", 20.0, "g", butter));
    }

    @Test
    void usesMillilitresForLiquids() {
        Product milk = product("Mleko", "100ml");
        found("mleko", milk);

        ImportedIngredient ingredient = matcher.match(new ExtractedIngredient("Mleko", "mleko", 1, "slice", 250.0), EMAIL);

        assertThat(ingredient).isEqualTo(new ImportedIngredient("Mleko", 250.0, "ml", milk));
    }

    @Test
    void usesHundredGramsWhenWeightIsUnknown() {
        Product sugar = product("Cukier", "100g");
        found("cukier", sugar);

        ImportedIngredient ingredient = matcher.match(new ExtractedIngredient("Cukier", "cukier", 1, "slice", null), EMAIL);

        assertThat(ingredient).isEqualTo(new ImportedIngredient("Cukier", 100, "g", sugar));
    }

    @Test
    void usesOnePieceForProductsCountedInPieces() {
        Product bun = product("Bułka", "pc");
        found("bułka", bun);

        ImportedIngredient ingredient = matcher.match(new ExtractedIngredient("Bułka", "bułka", 80, "g", 80.0), EMAIL);

        assertThat(ingredient).isEqualTo(new ImportedIngredient("Bułka", 1, "piece", bun));
    }

    @Test
    void keepsPiecesForProductsCountedInPieces() {
        Product bun = product("Bułka", "pc");
        found("bułka", bun);

        ImportedIngredient ingredient = matcher.match(new ExtractedIngredient("Bułki", "bułka", 3, "piece", null), EMAIL);

        assertThat(ingredient).isEqualTo(new ImportedIngredient("Bułki", 3, "piece", bun));
    }
}
