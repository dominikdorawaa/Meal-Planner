package com.mealories.server.shoppinglist;

import com.mealories.server.handler.ApiException;
import com.mealories.server.handler.InputChecks;
import com.mealories.server.recipe.RecipeService;
import com.mealories.server.user.User;
import com.mealories.server.user.UserRepository;
import jakarta.transaction.Transactional;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/shopping-list")
public class ShoppingListController {

    @Autowired
    private ShoppingListRepository shoppingListRepository;

    @Autowired
    private ShoppingListRecipeRepository shoppingListRecipeRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private RecipeService recipeService;

    private ResponseEntity<?> unauthorized() {
        throw new AuthenticationCredentialsNotFoundException("Authentication required");
    }

    private User getUser(Authentication authentication) {
        return userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new UsernameNotFoundException("User not found"));
    }

    @GetMapping
    public ResponseEntity<?> getMyShoppingList(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated())
            return unauthorized();
        User user = getUser(authentication);
        return ResponseEntity.ok(shoppingListRepository.findByUserOrderByIsCheckedAscIngredientNameAsc(user));
    }

    @GetMapping("/recipes")
    public ResponseEntity<?> getMyShoppingListRecipes(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated())
            return unauthorized();
        User user = getUser(authentication);
        return ResponseEntity.ok(shoppingListRecipeRepository.findByUser(user));
    }

    @PostMapping
    public ResponseEntity<?> addTask(@RequestBody ShoppingListItem item, Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated())
            return unauthorized();
        User user = getUser(authentication);
        InputChecks.requireName(item.getIngredientName(), "shopping.item-name-missing");
        item.setId(null);
        item.setUser(user);
        item.setRecipe(recipeService.findReferenced(item.getRecipe(), user.getEmail()));
        return ResponseEntity.ok(shoppingListRepository.save(item));
    }

    @PostMapping("/recipes")
    public ResponseEntity<?> addRecipeToList(@RequestBody ShoppingListRecipe recipe, Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated())
            return unauthorized();
        User user = getUser(authentication);
        InputChecks.requirePortions(recipe.getPortions());
        recipe.setId(null);
        recipe.setUser(user);
        recipe.setRecipe(recipeService.findReferenced(recipe.getRecipe(), user.getEmail()));
        if (recipe.getRecipe() == null)
            throw new ApiException(HttpStatus.BAD_REQUEST, "error.validation-failed");
        return ResponseEntity.ok(shoppingListRecipeRepository.save(recipe));
    }

    @PatchMapping("/{id}")
    public ResponseEntity<?> toggleItem(@PathVariable UUID id,
            @RequestBody ShoppingListItem partialUpdate, Authentication authentication) {
        return shoppingListRepository.findByIdAndUser(id, getUser(authentication)).map(item -> {
            if (partialUpdate.getIsChecked() != null) {
                item.setIsChecked(partialUpdate.getIsChecked());
            }
            return ResponseEntity.ok(shoppingListRepository.save(item));
        }).orElse(ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteItem(@PathVariable UUID id, Authentication authentication) {
        return shoppingListRepository.findByIdAndUser(id, getUser(authentication)).map(item -> {
            shoppingListRepository.delete(item);
            return ResponseEntity.ok().<Void>build();
        }).orElse(ResponseEntity.notFound().build());
    }

    @Transactional
    @DeleteMapping("/clear")
    public ResponseEntity<?> clearAll(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated())
            return unauthorized();
        User user = getUser(authentication);
        shoppingListRepository.deleteByUser(user);
        shoppingListRecipeRepository.deleteByUser(user);
        return ResponseEntity.ok().build();
    }
}
