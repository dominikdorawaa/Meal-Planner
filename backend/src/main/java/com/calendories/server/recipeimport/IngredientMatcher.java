package com.calendories.server.recipeimport;

import com.calendories.server.product.Product;
import com.calendories.server.product.ProductFilters;
import com.calendories.server.product.ProductMeasures;
import com.calendories.server.product.ProductService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
@RequiredArgsConstructor
public class IngredientMatcher {

    private static final ProductFilters NO_FILTERS = new ProductFilters(null, null, null, null);
    private static final String PIECE = "piece";

    private final ProductService productService;

    public ImportedIngredient match(ExtractedIngredient ingredient, String email) {
        List<Product> found = productService.search(ingredient.search(), NO_FILTERS, 0, 1, email).items();
        if (found.isEmpty()) {
            return new ImportedIngredient(ingredient.name(), ingredient.amount(), ingredient.unit(), null);
        }
        Product product = found.getFirst();
        if (product.nutritionFactor(ingredient.unit(), ingredient.amount()) != null) {
            return new ImportedIngredient(ingredient.name(), ingredient.amount(), ingredient.unit(), product);
        }
        String baseCode = ProductMeasures.baseCode(product.getUnit());
        double amount = PIECE.equals(baseCode) ? 1 : baseAmount(ingredient);
        return new ImportedIngredient(ingredient.name(), amount, baseCode, product);
    }

    private static double baseAmount(ExtractedIngredient ingredient) {
        if (ingredient.grams() != null) {
            return ingredient.grams();
        }
        return "g".equals(ingredient.unit()) || "ml".equals(ingredient.unit()) ? ingredient.amount() : 100;
    }
}
