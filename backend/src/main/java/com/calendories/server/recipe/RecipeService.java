package com.calendories.server.recipe;

import com.calendories.server.handler.ApiException;
import com.calendories.server.product.ProductRepository;
import com.calendories.server.user.User;
import com.calendories.server.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class RecipeService {

    static final String NOT_FOUND = "error.not-found";
    static final String FORBIDDEN = "error.forbidden";
    static final String INGREDIENT_PRODUCT_REQUIRED = "recipe.ingredient-product-required";
    static final String STEP_NAME_TOO_LONG = "recipe.step-name-too-long";
    static final String TOO_MANY_IMAGES = "recipe.too-many-images";
    static final int MAX_IMAGES = 3;

    private final RecipeRepository recipeRepository;
    private final SavedRecipeRepository savedRecipeRepository;
    private final UserRepository userRepository;
    private final ProductRepository productRepository;
    private final RecipeImageStorage imageStorage;

    @Transactional(readOnly = true)
    public List<Recipe> findVisible(String email) {
        UUID userId = optionalUserId(email);
        return describe(recipeRepository.findVisible(userId, RecipeVisibility.PUBLIC), userId);
    }

    @Transactional(readOnly = true)
    public List<Recipe> findSaved(String email) {
        UUID userId = requireUser(email).getId();
        return describe(savedRecipeRepository.findVisibleSavedRecipes(userId, RecipeVisibility.PUBLIC), userId);
    }

    @Transactional(readOnly = true)
    public Recipe findById(UUID id, String email) {
        UUID userId = optionalUserId(email);
        Recipe recipe = recipeRepository.findById(id)
                .filter(found -> isOwnedBy(found, userId) || isAvailableToOthers(found))
                .orElseThrow(RecipeService::notFound);
        return describe(recipe, userId, savedRecipeIds(userId));
    }

    @Transactional
    public Recipe create(Recipe recipe, String email) {
        UUID userId = requireUser(email).getId();
        recipe.setId(null);
        recipe.setCreatedBy(userId);
        recipe.setVisibility(RecipeVisibility.PRIVATE);
        recipe.setIsArchived(false);
        recipe.setSteps(cleanSteps(recipe.getSteps()));
        recipe.setImages(cleanImages(recipe.getImages()));
        if (recipe.getIngredients() == null) {
            recipe.setIngredients(new ArrayList<>());
        }
        recipe.getIngredients().forEach(ingredient -> linkIngredient(recipe, ingredient));
        return describe(recipeRepository.save(recipe), userId, savedRecipeIds(userId));
    }

    @Transactional
    public Recipe update(UUID id, Recipe details, String email) {
        UUID userId = requireUser(email).getId();
        Recipe recipe = findEditable(id, userId);
        recipe.setName(details.getName());
        if (details.isImagesSent()) {
            List<RecipeImage> images = cleanImages(details.getImages());
            deleteRemovedImagesAfterCommit(recipe.getImages(), images, recipe.getCreatedBy());
            recipe.getImages().clear();
            recipe.getImages().addAll(images);
        }
        recipe.copyStoredNutrition(details);
        recipe.setPrepTime(details.getPrepTime());
        recipe.setPortions(details.getPortions());
        recipe.setSteps(cleanSteps(details.getSteps()));
        if (recipe.getIngredients() == null) {
            recipe.setIngredients(new ArrayList<>());
        }
        recipe.getIngredients().clear();
        if (details.getIngredients() != null) {
            details.getIngredients().forEach(ingredient -> {
                linkIngredient(recipe, ingredient);
                recipe.getIngredients().add(ingredient);
            });
        }
        return describe(recipeRepository.save(recipe), userId, savedRecipeIds(userId));
    }

    @Transactional
    public Recipe setArchived(UUID id, boolean archived, String email) {
        UUID userId = requireUser(email).getId();
        Recipe recipe = findEditable(id, userId);
        recipe.setIsArchived(archived);
        return describe(recipeRepository.save(recipe), userId, savedRecipeIds(userId));
    }

    @Transactional
    public void save(UUID id, String email) {
        UUID userId = requireUser(email).getId();
        Recipe recipe = recipeRepository.findById(id)
                .filter(found -> !found.getIsArchived())
                .filter(found -> isOwnedBy(found, userId) || isAvailableToOthers(found))
                .orElseThrow(RecipeService::notFound);
        if (!savedRecipeRepository.existsByUserIdAndRecipeId(userId, id)) {
            savedRecipeRepository.save(new SavedRecipe(userId, recipe));
        }
    }

    @Transactional
    public void unsave(UUID id, String email) {
        UUID userId = requireUser(email).getId();
        savedRecipeRepository.deleteByUserIdAndRecipeId(userId, id);
    }

    private static List<RecipeStep> cleanSteps(List<RecipeStep> steps) {
        if (steps == null) {
            return new ArrayList<>();
        }
        List<RecipeStep> cleaned = steps.stream()
                .filter(step -> step != null && !step.isEmpty())
                .toList();
        if (cleaned.stream().anyMatch(step -> step.name() != null && step.name().length() > RecipeStep.MAX_NAME_LENGTH)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, STEP_NAME_TOO_LONG);
        }
        return new ArrayList<>(cleaned);
    }

    private static List<RecipeImage> cleanImages(List<RecipeImage> images) {
        if (images == null) {
            return new ArrayList<>();
        }
        Set<String> seenUrls = new HashSet<>();
        List<RecipeImage> cleaned = images.stream()
                .filter(image -> image != null && image.hasUrl())
                .map(RecipeImage::cleaned)
                .filter(image -> seenUrls.add(image.getUrl()))
                .toList();
        if (cleaned.size() > MAX_IMAGES) {
            throw new ApiException(HttpStatus.BAD_REQUEST, TOO_MANY_IMAGES);
        }
        return new ArrayList<>(cleaned);
    }

    private void deleteRemovedImagesAfterCommit(List<RecipeImage> previous, List<RecipeImage> current, UUID ownerId) {
        Set<String> kept = current.stream().map(RecipeImage::getUrl).collect(Collectors.toSet());
        List<String> removed = previous.stream()
                .map(RecipeImage::getUrl)
                .filter(url -> !kept.contains(url))
                .distinct()
                .toList();
        if (removed.isEmpty()) {
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                removed.stream()
                        .filter(url -> !recipeRepository.isImageUsed(url))
                        .forEach(url -> imageStorage.delete(url, ownerId));
            }
        });
    }

    public User requireUser(String email) {
        if (email == null) {
            throw new AuthenticationCredentialsNotFoundException("Authentication required");
        }
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new UsernameNotFoundException("User not found"));
    }

    private UUID optionalUserId(String email) {
        if (email == null) {
            return null;
        }
        return userRepository.findByEmail(email).map(User::getId).orElse(null);
    }

    private Recipe findEditable(UUID id, UUID userId) {
        Recipe recipe = recipeRepository.findById(id).orElseThrow(RecipeService::notFound);
        if (isOwnedBy(recipe, userId)) {
            return recipe;
        }
        if (isAvailableToOthers(recipe)) {
            throw new ApiException(HttpStatus.FORBIDDEN, FORBIDDEN);
        }
        throw notFound();
    }

    private static boolean isOwnedBy(Recipe recipe, UUID userId) {
        return userId != null && userId.equals(recipe.getCreatedBy());
    }

    private static boolean isAvailableToOthers(Recipe recipe) {
        return recipe.getVisibility() == RecipeVisibility.PUBLIC && !recipe.getIsArchived();
    }

    private Set<UUID> savedRecipeIds(UUID userId) {
        return userId == null ? Set.of() : savedRecipeRepository.findRecipeIdsByUserId(userId);
    }

    private List<Recipe> describe(List<Recipe> recipes, UUID userId) {
        Set<UUID> savedIds = savedRecipeIds(userId);
        recipes.forEach(recipe -> describe(recipe, userId, savedIds));
        return recipes;
    }

    private static Recipe describe(Recipe recipe, UUID userId, Set<UUID> savedIds) {
        recipe.setOwn(isOwnedBy(recipe, userId));
        recipe.setSaved(savedIds.contains(recipe.getId()));
        return recipe;
    }

    private void linkIngredient(Recipe recipe, RecipeIngredient ingredient) {
        ingredient.setId(null);
        ingredient.setRecipe(recipe);
        UUID productId = ingredient.getProduct() == null ? null : ingredient.getProduct().getId();
        ingredient.setProduct(Optional.ofNullable(productId)
                .flatMap(productRepository::findById)
                .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, INGREDIENT_PRODUCT_REQUIRED)));
    }

    private static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, NOT_FOUND);
    }
}
