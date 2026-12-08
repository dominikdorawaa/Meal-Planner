package com.calendories.server.meal;

import com.calendories.server.handler.ApiException;
import com.calendories.server.product.Product;
import com.calendories.server.product.ProductService;
import com.calendories.server.recipe.RecipeService;
import com.calendories.server.user.User;
import com.calendories.server.user.UserRepository;
import com.calendories.server.user.UserService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

@RestController
@RequestMapping("/api/meals")
public class MealController {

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

    private ResponseEntity<?> unauthorized() {
        throw new AuthenticationCredentialsNotFoundException("Authentication required");
    }

    @GetMapping
    public ResponseEntity<?> getMyMeals(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated())
            return unauthorized();
        String email = authentication.getName();
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new UsernameNotFoundException("User not found"));
        return ResponseEntity.ok(userMealRepository.findByUser(user));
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
        if (meal.getMealDate() == null)
            throw new ApiException(HttpStatus.BAD_REQUEST, "error.validation-failed");
        meal.setId(null);
        meal.setUser(user);
        meal.setProduct(visibleProduct(meal.getProduct(), email));
        meal.setRecipe(recipeService.findReferenced(meal.getRecipe(), email));

        return ResponseEntity.ok(userMealRepository.save(meal));
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> updateMeal(@PathVariable UUID id, @RequestBody UserMeal mealDetails,
            Authentication authentication) {
        return findOwnMeal(id, authentication).map(meal -> {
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

    private Optional<UserMeal> findOwnMeal(UUID id, Authentication authentication) {
        return userMealRepository.findByIdAndUser(id, userService.requireUser(authentication.getName()));
    }

    private Product visibleProduct(Product product, String email) {
        if (product == null || product.getId() == null) {
            return null;
        }
        return productService.findVisible(product.getId(), email)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "error.not-found"));
    }
}
