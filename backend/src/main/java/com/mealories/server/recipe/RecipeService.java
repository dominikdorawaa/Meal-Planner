package com.mealories.server.recipe;

import com.mealories.server.handler.ApiException;
import com.mealories.server.handler.InputChecks;
import com.mealories.server.product.Product;
import com.mealories.server.product.ProductRepository;
import com.mealories.server.user.User;
import com.mealories.server.user.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class RecipeService {

    static final String NOT_FOUND = "error.not-found";
    static final String FORBIDDEN = "error.forbidden";
    static final String INGREDIENT_PRODUCT_REQUIRED = "recipe.ingredient-product-required";
    static final String NAME_MISSING = "recipe.name-missing";
    static final String INGREDIENT_NAME_MISSING = "recipe.ingredient-name-missing";
    static final String INGREDIENT_AMOUNT_MISSING = "recipe.ingredient-amount-missing";
    static final String STEP_NAME_TOO_LONG = "recipe.step-name-too-long";
    static final String TOO_MANY_IMAGES = "recipe.too-many-images";
    static final String SOURCE_URL_INVALID = "recipe.source-url-invalid";
    static final int MAX_SOURCE_URL_LENGTH = 2048;
    private static final Set<String> SOURCE_URL_SCHEMES = Set.of("http", "https");
    static final int MAX_IMAGES = 3;
    static final int MAX_OVEN_TEMPERATURE = 300;
    static final int MAX_OVEN_TIME = 1440;

    private final RecipeRepository recipeRepository;
    private final SavedRecipeRepository savedRecipeRepository;
    private final UserService userService;
    private final ProductRepository productRepository;
    private final RecipeImageStorage imageStorage;

    @Transactional(readOnly = true)
    public List<Recipe> findVisible(String email) {
        UUID userId = userService.findUserId(email);
        return describe(recipeRepository.findVisible(userId, RecipeVisibility.PUBLIC), userId);
    }

    @Transactional(readOnly = true)
    public List<Recipe> findSaved(String email) {
        UUID userId = userService.requireUser(email).getId();
        return describe(savedRecipeRepository.findVisibleSavedRecipes(userId, RecipeVisibility.PUBLIC), userId);
    }

    @Transactional(readOnly = true)
    public Recipe findById(UUID id, String email) {
        UUID userId = userService.findUserId(email);
        Recipe recipe = recipeRepository.findById(id)
                .filter(found -> isOwnedBy(found, userId) || isAvailableToOthers(found))
                .orElseThrow(RecipeService::notFound);
        return describe(recipe, userId, savedRecipeIds(userId));
    }

    @Transactional(readOnly = true)
    public Recipe findReferenced(Recipe reference, String email) {
        return reference == null || reference.getId() == null ? null : findById(reference.getId(), email);
    }

    @Transactional
    public Recipe create(Recipe recipe, String email) {
        User user = userService.requireUser(email);
        UUID userId = user.getId();
        validate(recipe);
        recipe.setId(null);
        recipe.setCreatedBy(userId);
        recipe.setVisibility(RecipeVisibility.PRIVATE);
        recipe.setIsArchived(false);
        recipe.setSteps(cleanSteps(recipe.getSteps()));
        recipe.setOvenTemperature(cleanOvenTemperature(recipe.getOvenTemperature()));
        recipe.setOvenTime(cleanOvenTime(recipe.getOvenTime()));
        recipe.setOvenMode(cleanOvenMode(recipe.getAppliance(), recipe.getOvenMode()));
        recipe.setImages(cleanImages(recipe.getImages()));
        recipe.setSourceUrl(cleanSourceUrl(recipe.getSourceUrl()));
        if (recipe.getIngredients() == null) {
            recipe.setIngredients(new ArrayList<>());
        }
        linkIngredients(recipe, recipe.getIngredients(), user);
        IngredientSections.arrange(recipe.getIngredients());
        return describe(recipeRepository.save(recipe), userId, savedRecipeIds(userId));
    }

    @Transactional
    public Recipe update(UUID id, Recipe details, String email) {
        User user = userService.requireUser(email);
        UUID userId = user.getId();
        Recipe recipe = findEditable(id, userId);
        validate(details);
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
        recipe.setOvenTemperature(cleanOvenTemperature(details.getOvenTemperature()));
        recipe.setOvenTime(cleanOvenTime(details.getOvenTime()));
        recipe.setAppliance(details.getAppliance());
        recipe.setOvenMode(cleanOvenMode(details.getAppliance(), details.getOvenMode()));
        recipe.setSteps(cleanSteps(details.getSteps()));
        recipe.setSourceUrl(cleanSourceUrl(details.getSourceUrl()));
        if (recipe.getIngredients() == null) {
            recipe.setIngredients(new ArrayList<>());
        }
        recipe.getIngredients().clear();
        if (details.getIngredients() != null) {
            linkIngredients(recipe, details.getIngredients(), user);
            recipe.getIngredients().addAll(details.getIngredients());
        }
        IngredientSections.arrange(recipe.getIngredients());
        return describe(recipeRepository.save(recipe), userId, savedRecipeIds(userId));
    }

    @Transactional
    public Recipe setArchived(UUID id, boolean archived, String email) {
        UUID userId = userService.requireUser(email).getId();
        Recipe recipe = findEditable(id, userId);
        recipe.setIsArchived(archived);
        return describe(recipeRepository.save(recipe), userId, savedRecipeIds(userId));
    }

    @Transactional
    public void save(UUID id, String email) {
        UUID userId = userService.requireUser(email).getId();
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
        UUID userId = userService.requireUser(email).getId();
        savedRecipeRepository.deleteByUserIdAndRecipeId(userId, id);
    }

    private static void validate(Recipe recipe) {
        InputChecks.requireName(recipe.getName(), NAME_MISSING);
        List<RecipeIngredient> ingredients = recipe.getIngredients() == null ? List.of() : recipe.getIngredients();
        ingredients.forEach(RecipeService::validate);
        InputChecks.requireNutrition(recipe.getKcal(), recipe.getProtein(), recipe.getFat(), recipe.getCarbs());
        InputChecks.requirePortions(recipe.getPortions());
    }

    private static void validate(RecipeIngredient ingredient) {
        InputChecks.require(ingredient != null && productId(ingredient) != null, INGREDIENT_PRODUCT_REQUIRED);
        InputChecks.requireName(ingredient.getName(), INGREDIENT_NAME_MISSING);
        InputChecks.require(ingredient.getAmount() != null && InputChecks.isNotNegative(ingredient.getAmount())
                && ingredient.getUnit() != null && !ingredient.getUnit().isBlank(), INGREDIENT_AMOUNT_MISSING);
    }

    static Integer cleanOvenTemperature(Integer temperature) {
        if (temperature == null || temperature <= 0) {
            return null;
        }
        return Math.min(temperature, MAX_OVEN_TEMPERATURE);
    }

    static Integer cleanOvenTime(Integer minutes) {
        if (minutes == null || minutes <= 0) {
            return null;
        }
        return Math.min(minutes, MAX_OVEN_TIME);
    }

    static OvenMode cleanOvenMode(CookingAppliance appliance, OvenMode mode) {
        return appliance == CookingAppliance.AIR_FRYER ? null : mode;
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
                        .forEach(url -> Thread.startVirtualThread(() -> imageStorage.delete(url, ownerId)));
            }
        });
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

    private void linkIngredients(Recipe recipe, List<RecipeIngredient> ingredients, User user) {
        Set<UUID> productIds = ingredients.stream()
                .map(RecipeService::productId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<UUID, Product> products = productRepository.findAllById(productIds).stream()
                .filter(product -> product.isVisibleTo(user))
                .collect(Collectors.toMap(Product::getId, Function.identity()));
        ingredients.forEach(ingredient -> {
            Product product = products.get(productId(ingredient));
            if (product == null) {
                throw new ApiException(HttpStatus.BAD_REQUEST, INGREDIENT_PRODUCT_REQUIRED);
            }
            ingredient.setId(null);
            ingredient.setRecipe(recipe);
            ingredient.setName(IngredientNames.capitalize(ingredient.getName()));
            ingredient.setProduct(product);
        });
    }

    private static UUID productId(RecipeIngredient ingredient) {
        return ingredient.getProduct() == null ? null : ingredient.getProduct().getId();
    }

    static String cleanSourceUrl(String sourceUrl) {
        if (sourceUrl == null || sourceUrl.isBlank()) {
            return null;
        }
        String trimmed = sourceUrl.trim();
        try {
            URI uri = new URI(trimmed);
            if (trimmed.length() <= MAX_SOURCE_URL_LENGTH && uri.getScheme() != null && uri.getHost() != null
                    && SOURCE_URL_SCHEMES.contains(uri.getScheme().toLowerCase(Locale.ROOT))) {
                return trimmed;
            }
        } catch (URISyntaxException exception) {
            throw new ApiException(HttpStatus.BAD_REQUEST, SOURCE_URL_INVALID);
        }
        throw new ApiException(HttpStatus.BAD_REQUEST, SOURCE_URL_INVALID);
    }

    private static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, NOT_FOUND);
    }
}
