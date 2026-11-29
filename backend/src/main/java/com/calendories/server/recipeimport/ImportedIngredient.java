package com.calendories.server.recipeimport;

import com.calendories.server.product.Product;

public record ImportedIngredient(String name, double amount, String unit, Product product, boolean estimated,
                                 String search) {
}
