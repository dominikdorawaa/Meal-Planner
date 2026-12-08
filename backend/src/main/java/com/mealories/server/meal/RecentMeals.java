package com.mealories.server.meal;

import com.mealories.server.product.Product;
import com.mealories.server.product.ProductRepository;
import com.mealories.server.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;

import java.time.OffsetDateTime;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
public class RecentMeals {

    static final int MAX_PRODUCTS = 30;

    private static final Comparator<RecentMeal> NEWEST_FIRST = Comparator.comparing(RecentMeal::createdAt,
            Comparator.nullsLast(Comparator.reverseOrder()));

    private final UserMealRepository userMealRepository;
    private final ProductRepository productRepository;

    public record RecipeReference(UUID id) {
    }

    public record RecentMeal(OffsetDateTime createdAt, Product product, RecipeReference recipe) {
    }

    public record LastUse(UUID id, OffsetDateTime usedAt) {
    }

    public List<RecentMeal> find(User user) {
        List<LastUse> productUses = userMealRepository.findLastProductUses(user, Limit.of(MAX_PRODUCTS));
        Map<UUID, Product> products = productRepository.findAllById(productUses.stream().map(LastUse::id).toList())
                .stream()
                .collect(Collectors.toMap(Product::getId, Function.identity()));
        Stream<RecentMeal> recentProducts = productUses.stream()
                .filter(use -> products.containsKey(use.id()))
                .map(use -> new RecentMeal(use.usedAt(), products.get(use.id()), null));
        Stream<RecentMeal> recentRecipes = userMealRepository.findLastRecipeUses(user).stream()
                .map(use -> new RecentMeal(use.usedAt(), null, new RecipeReference(use.id())));
        return Stream.concat(recentProducts, recentRecipes).sorted(NEWEST_FIRST).toList();
    }
}
