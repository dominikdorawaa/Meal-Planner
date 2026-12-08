package com.mealories.server.meal;

import com.mealories.server.product.Product;
import com.mealories.server.user.User;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserMealRepository extends JpaRepository<UserMeal, UUID> {
    List<UserMeal> findByUserAndMealDate(User user, LocalDate mealDate);
    Optional<UserMeal> findByIdAndUser(UUID id, User user);

    boolean existsByProduct(Product product);

    @Query("""
            select m from UserMeal m
            where m.user = :user and m.mealDate between :from and :to
            order by m.mealDate, m.createdAt, m.id
            """)
    List<UserMeal> findInRange(User user, LocalDate from, LocalDate to);

    @Query("""
            select new com.mealories.server.meal.RecentMeals$LastUse(p.id, max(m.createdAt))
            from UserMeal m join m.product p
            where m.user = :user and p.deletedAt is null and p.kcal is not null
            group by p.id
            order by max(m.createdAt) desc nulls last, p.id
            """)
    List<RecentMeals.LastUse> findLastProductUses(User user, Limit limit);

    @Query("""
            select new com.mealories.server.meal.RecentMeals$LastUse(m.recipe.id, max(m.createdAt))
            from UserMeal m
            where m.user = :user and m.recipe is not null
            group by m.recipe.id
            """)
    List<RecentMeals.LastUse> findLastRecipeUses(User user);
}
