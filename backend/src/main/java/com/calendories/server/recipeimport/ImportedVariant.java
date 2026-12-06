package com.calendories.server.recipeimport;

import com.calendories.server.product.Product;

public record ImportedVariant(String label, double amount, String unit, Product product, String name) {

    public ImportedVariant(String label, double amount, String unit, Product product) {
        this(label, amount, unit, product, null);
    }

    ImportedVariant named(String ingredientName) {
        return new ImportedVariant(label, amount, unit, product, ingredientName);
    }
}
