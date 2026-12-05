package com.calendories.server.recipeimport;

import com.calendories.server.product.Product;

public record ImportedVariant(String label, double amount, String unit, Product product) {
}
