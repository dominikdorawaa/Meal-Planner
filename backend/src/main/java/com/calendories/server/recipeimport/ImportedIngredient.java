package com.calendories.server.recipeimport;

import com.calendories.server.product.Product;

import java.util.List;

public record ImportedIngredient(String name, double amount, String unit, Product product, boolean estimated,
                                 String search, List<ImportedVariant> variants) {

    public ImportedIngredient {
        variants = variants == null ? List.of() : List.copyOf(variants);
    }

    ImportedIngredient withVariants(List<ImportedVariant> found) {
        return new ImportedIngredient(name, amount, unit, product, estimated, search, found);
    }
}
