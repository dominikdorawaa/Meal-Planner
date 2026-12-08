package com.mealories.server.meal;

import com.mealories.server.handler.InputChecks;
import com.mealories.server.product.ProductService;
import com.mealories.server.recipe.RecipeService;
import com.mealories.server.user.User;
import com.mealories.server.user.UserRepository;
import com.mealories.server.user.UserService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@RestController
@RequestMapping("/api/meals")
public class MealController {

    private static final LocalDate FIRST_DATE = LocalDate.of(1, 1, 1);
    private static final LocalDate LAST_DATE = LocalDate.of(9999, 12, 31);

    @Autowired
    private UserMealRepository userMealRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ProductService productService;

    @Autowired
    private RecipeService recipeService;

    @Autowired
    private UserService userService;

    @Autowired
    private RecentMeals recentMeals;

    private ResponseEntity<?> unauthorized() {
        throw new AuthenticationCredentialsNotFoundException("Authentication required");
    }

    @GetMapping
    public ResponseEntity<?> getMyMeals(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated())
            return unauthorized();
        String email = authentication.getName();
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new UsernameNotFoundException("User not found"));
        return ResponseEntity.ok(userMealRepository.findInRange(user, from == null ? FIRST_DATE : from,
                to == null ? LAST_DATE : to));
    }

    @GetMapping("/recent")
    public List<RecentMeals.RecentMeal> getRecentMeals(Authentication authentication) {
        return recentMeals.find(userService.requireUser(authentication.getName()));
    }

    @GetMapping("/{id}")
    public ResponseEntity<UserMeal> getMeal(@PathVariable UUID id, Authentication authentication) {
        return ResponseEntity.of(findOwnMeal(id, authentication));
    }

    @GetMapping("/day/{date}")
    public ResponseEntity<?> getMealsForDay(@PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated())
            return unauthorized();
        String email = authentication.getName();
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new UsernameNotFoundException("User not found"));
        return ResponseEntity.ok(userMealRepository.findByUserAndMealDate(user, date));
    }

    @PostMapping
    public ResponseEntity<?> addMeal(@RequestBody UserMeal meal, Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated())
            return unauthorized();
        String email = authentication.getName();
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new UsernameNotFoundException("User not found"));
        InputChecks.require(meal.getMealDate() != null, "meal.date-missing");
        InputChecks.requireName(meal.getMealType(), "meal.type-missing");
        validateAmounts(meal);
        meal.setId(null);
        meal.setUser(user);
        meal.setProduct(productService.findReferenced(meal.getProduct(), email));
        meal.setRecipe(recipeService.findReferenced(meal.getRecipe(), email));

        return ResponseEntity.ok(userMealRepository.save(meal));
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> updateMeal(@PathVariable UUID id, @RequestBody UserMeal mealDetails,
            Authentication authentication) {
        return findOwnMeal(id, authentication).map(meal -> {
            validateAmounts(mealDetails);
            meal.setManualName(mealDetails.getManualName());
            meal.setManualKcal(mealDetails.getManualKcal());
            meal.setManualProtein(mealDetails.getManualProtein());
            meal.setManualFat(mealDetails.getManualFat());
            meal.setManualCarbs(mealDetails.getManualCarbs());
            meal.setPortionsConsumed(mealDetails.getPortionsConsumed());
            meal.setMeasureCode(mealDetails.getMeasureCode());
            meal.setMeasureAmount(mealDetails.getMeasureAmount());
            return ResponseEntity.ok(userMealRepository.save(meal));
        }).orElse(ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteMeal(@PathVariable UUID id, Authentication authentication) {
        return findOwnMeal(id, authentication).map(meal -> {
            userMealRepository.delete(meal);
            return ResponseEntity.ok().<Void>build();
        }).orElse(ResponseEntity.notFound().build());
    }

    private static void validateAmounts(UserMeal meal) {
        InputChecks.requireNameLength(meal.getManualName());
        InputChecks.requireNutrition(meal.getManualKcal(), meal.getManualProtein(), meal.getManualFat(),
                meal.getManualCarbs());
        InputChecks.requirePortions(meal.getPortionsConsumed());
    }

    private Optional<UserMeal> findOwnMeal(UUID id, Authentication authentication) {
        return userMealRepository.findByIdAndUser(id, userService.requireUser(authentication.getName()));
    }
}
