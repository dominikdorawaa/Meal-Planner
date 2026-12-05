package com.calendories.server.recipeimport;

import com.calendories.server.product.Product;

import java.util.List;

public record ImportedIngredient(String name, double amount, String unit, Product product, boolean estimated,
                                 String search, List<ImportedVariant> variants, String section) {

    public ImportedIngredient {
        variants = variants == null ? List.of() : List.copyOf(variants);
    }

    public ImportedIngredient(String name, double amount, String unit, Product product, boolean estimated,
                              String search, List<ImportedVariant> variants) {
        this(name, amount, unit, product, estimated, search, variants, null);
    }

    ImportedIngredient withVariants(List<ImportedVariant> found) {
        return new ImportedIngredient(name, amount, unit, product, estimated, search, found, section);
    }
}
