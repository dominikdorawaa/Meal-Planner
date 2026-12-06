package com.calendories.server.recipeimport;

import com.calendories.server.off.OffLookupService;
import com.calendories.server.off.OffProduct;
import com.calendories.server.product.Measure;
import com.calendories.server.product.MeasureKind;
import com.calendories.server.product.MeasureKindRepository;
import com.calendories.server.product.NutritionValidator;
import com.calendories.server.product.Product;
import com.calendories.server.product.ProductFilters;
import com.calendories.server.product.ProductMeasures;
import com.calendories.server.product.ProductService;
import com.calendories.server.product.ProductSource;
import com.calendories.server.product.ProductStatus;
import com.calendories.server.recipe.IngredientNames;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Slf4j
@Component
@RequiredArgsConstructor
public class IngredientMatcher {

    static final int CANDIDATES = 5;
    static final int MAX_OFF_SEARCHES = 3;
    static final int MAX_NAME_LENGTH = 255;
    static final Set<String> ESTIMATE_MEASURES = Set.of("piece", "slice", "clove", "tbsp", "tsp", "cup", "pinch");
    static final String PER_GRAMS = "100g";
    static final String PER_MILLILITERS = "100ml";
    static final Duration MIN_AI_TIME = Duration.ofSeconds(3);
    static final Duration MIN_OFF_TIME = Duration.ofSeconds(8);
    static final int MAX_VARIANTS = 3;

    static final String CHOOSE_PROMPT = """
            You match recipe ingredients to products from a food database and answer with JSON only.
            The user sends {"ingredients": [{"id", "name", "amount", "unit", "grams", "candidates": [{"id", "name",
            "brand", "per", "measures"}]}]}. "per" tells whether nutrition is given per 100g, 100ml or piece and
            "measures" maps each measure code of the candidate to its grams or millilitres.
            Answer in this shape: {"ingredients": [{"id": 0, "product": 1, "label": "", "amount": 0, "unit": "",
            "alternatives": [{"product": 2, "label": ""}]}]} with one entry for every ingredient. Rules:
            - "product" is the id of the candidate that is the same food as the ingredient, or null when no
              candidate is. Prefer plain, unbranded products. Never pick a dish, a snack or a different form of the
              food, for example flour is not bread and garlic is not garlic sauce.
            - "amount" and "unit" give the recipe amount in one of the measure codes of the chosen candidate,
              converted with its grams when the recipe uses a measure the candidate does not have.
            - "alternatives" lists up to 3 other candidates that are the same food in another variant, such as
              another fat content, flour type or flavour, but only when the recipe does not say which variant it
              needs or no candidate is exactly the ingredient. Otherwise it is an empty list.
            - "label" is a very short name that tells the variant apart from the others, for example "3,2%%",
              "typ 650" or "orkiszowa", written in %s. Give it for the chosen product and every alternative.
            - When "product" is null, add "estimate": {"name": "", "per": "100g", "kcal": 0, "protein": 0, "fat": 0,
              "carbs": 0, "measures": {"piece": 0}, "amount": 0, "unit": ""}. "name" is a short generic product
              name in %s, "per" is 100ml for liquids and 100g otherwise, nutrition values are typical for 100 g or
              100 ml of the raw product, "measures" gives grams or millilitres of one piece, slice, clove, tbsp, tsp,
              cup or pinch when the food is usually measured that way, and "amount" with "unit" give the recipe
              amount in one of those measures or in g or ml.
            """;

    static final String OFF_PROMPT = """
            You match recipe ingredients to products from Open Food Facts and answer with JSON only.
            The user sends {"ingredients": [{"id", "name", "amount", "unit", "candidates": [{"id", "name", "brand",
            "kcal"}]}]}. Answer in this shape: {"ingredients": [{"id": 0, "product": 1}]} with one entry for every
            ingredient. "product" is the id of the candidate that is the same food as the ingredient, or null when no
            candidate is. Never pick a dish, a snack or a different form of the food.
            """;

    private static final ProductFilters NO_FILTERS = new ProductFilters(null, null, null, null);
    private static final String PIECE = "piece";
    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private final ProductService productService;
    private final OffLookupService offLookupService;
    private final MeasureKindRepository measureKindRepository;
    private final OpenRouterChat chat;

    public List<ImportedIngredient> match(List<ExtractedIngredient> ingredients, String email, Locale language,
                                          ProviderRequests aiRequests) {
        List<ExtractedIngredient> asked = new ArrayList<>(ingredients);
        List<List<Integer>> foods = new ArrayList<>();
        for (ExtractedIngredient ingredient : ingredients) {
            List<Integer> indexes = new ArrayList<>();
            for (ExtractedIngredient.Alternative alternative : ingredient.alternatives()) {
                indexes.add(asked.size());
                asked.add(ingredient.as(alternative));
            }
            foods.add(indexes);
        }
        List<List<Product>> candidates = asked.stream().map(ingredient -> candidates(ingredient, email)).toList();
        Map<Integer, IngredientChoice> choices = ask(
                CHOOSE_PROMPT.formatted(language.getDisplayLanguage(Locale.ENGLISH),
                        language.getDisplayLanguage(Locale.ENGLISH)),
                chooseRequest(asked, candidates), aiRequests);
        List<ImportedIngredient> matched = new ArrayList<>();
        List<Integer> unmatched = new ArrayList<>();
        for (int index = 0; index < ingredients.size(); index++) {
            ExtractedIngredient ingredient = ingredients.get(index);
            IngredientChoice choice = choices == null ? null : choices.get(index);
            Product product = choice == null ? first(candidates.get(index)) : candidate(candidates.get(index), choice.product());
            if (product == null) {
                matched.add(withoutProduct(ingredient));
                if (choice != null) {
                    unmatched.add(index);
                }
            } else {
                ImportedIngredient chosen = choice == null ? withProduct(ingredient, product, null, null, false)
                        : withProduct(ingredient, product, choice.amount(), choice.unit(), false);
                List<ImportedVariant> variants = choice == null ? List.of()
                        : variants(ingredient, chosen, choice, candidates.get(index));
                matched.add(chosen.withVariants(withFoods(chosen, variants,
                        foods(asked, foods.get(index), choices, candidates, product))));
            }
        }
        Map<Integer, Product> fromOff = searchOff(ingredients, unmatched, aiRequests);
        for (int index : unmatched) {
            ExtractedIngredient ingredient = ingredients.get(index);
            Product offProduct = fromOff.get(index);
            IngredientChoice.Estimate estimate = choices.get(index).estimate();
            Product estimated = offProduct != null || estimate == null ? null : estimatedProduct(estimate, ingredient);
            ImportedIngredient fallback = null;
            if (offProduct != null) {
                fallback = withProduct(ingredient, offProduct, null, null, false);
            } else if (estimated != null) {
                fallback = withProduct(ingredient, estimated, estimate.amount(), estimate.unit(), true);
            }
            if (fallback != null) {
                matched.set(index, fallback.withVariants(withFoods(fallback, List.of(),
                        foods(asked, foods.get(index), choices, candidates, fallback.product()))));
            }
        }
        return matched;
    }

    private static List<ImportedVariant> variants(ExtractedIngredient ingredient, ImportedIngredient chosen,
                                                  IngredientChoice choice, List<Product> candidates) {
        List<ImportedVariant> variants = new ArrayList<>();
        Set<Integer> seen = new HashSet<>(List.of(choice.product()));
        for (IngredientChoice.Alternative alternative : choice.alternatives()) {
            Product product = candidate(candidates, alternative.product());
            if (variants.size() < MAX_VARIANTS && product != null && seen.add(alternative.product())) {
                ImportedIngredient converted = withProduct(ingredient, product, null, null, false);
                variants.add(new ImportedVariant(label(alternative.label(), product), converted.amount(),
                        converted.unit(), product));
            }
        }
        if (variants.isEmpty()) {
            return List.of();
        }
        variants.addFirst(new ImportedVariant(label(choice.label(), chosen.product()), chosen.amount(), chosen.unit(),
                chosen.product()));
        return variants;
    }

    private static List<ImportedVariant> foods(List<ExtractedIngredient> asked, List<Integer> indexes,
                                               Map<Integer, IngredientChoice> choices, List<List<Product>> candidates,
                                               Product chosen) {
        List<ImportedVariant> foods = new ArrayList<>();
        Set<Product> seen = new HashSet<>(List.of(chosen));
        for (int index : indexes) {
            ExtractedIngredient food = asked.get(index);
            IngredientChoice choice = choices == null ? null : choices.get(index);
            Product product = choices == null ? first(candidates.get(index))
                    : choice == null ? null : candidate(candidates.get(index), choice.product());
            if (product != null && seen.add(product)) {
                ImportedIngredient converted = choice == null ? withProduct(food, product, null, null, false)
                        : withProduct(food, product, choice.amount(), choice.unit(), false);
                foods.add(new ImportedVariant(food.name(), converted.amount(), converted.unit(), product, food.name()));
            }
        }
        return foods;
    }

    private static List<ImportedVariant> withFoods(ImportedIngredient chosen, List<ImportedVariant> variants,
                                                   List<ImportedVariant> foods) {
        if (foods.isEmpty()) {
            return variants;
        }
        List<ImportedVariant> all = new ArrayList<>();
        all.add(new ImportedVariant(chosen.name(), chosen.amount(), chosen.unit(), chosen.product(), chosen.name()));
        all.addAll(foods);
        List<Product> foodProducts = foods.stream().map(ImportedVariant::product).toList();
        variants.stream().skip(1).filter(variant -> !foodProducts.contains(variant.product()))
                .limit(Math.max(0, MAX_VARIANTS - foods.size()))
                .map(variant -> variant.named(chosen.name()))
                .forEach(all::add);
        return all;
    }

    private static String label(String label, Product product) {
        return label == null || label.isBlank() ? product.getName() : IngredientNames.capitalize(label);
    }

    private List<Product> candidates(ExtractedIngredient ingredient, String email) {
        return productService.search(ingredient.search(), NO_FILTERS, 0, CANDIDATES, email).items().stream()
                .sorted(Comparator.comparing(product -> product.getSource() != ProductSource.BASIC))
                .toList();
    }

    private Map<Integer, IngredientChoice> ask(String prompt, Object request, ProviderRequests aiRequests) {
        Duration timeLeft = aiRequests.timeLeft();
        if (!chat.configured() || !enoughTime(timeLeft, MIN_AI_TIME) || !aiRequests.reserve()) {
            return null;
        }
        try {
            return IngredientChoiceParser.parse(chat.complete(prompt, MAPPER.writeValueAsString(request), timeLeft));
        } catch (RecipeReaderException exception) {
            log.warn("Ingredient matching answer failed: {}", exception.reason(), exception);
            if (exception.reason() == RecipeReaderException.Reason.DAILY_LIMIT) {
                aiRequests.dailyLimitReached();
            }
            return null;
        }
    }

    private static Map<String, Object> chooseRequest(List<ExtractedIngredient> ingredients,
                                                     List<List<Product>> candidates) {
        List<Map<String, Object>> entries = new ArrayList<>();
        for (int index = 0; index < ingredients.size(); index++) {
            ExtractedIngredient ingredient = ingredients.get(index);
            List<Map<String, Object>> options = new ArrayList<>();
            List<Product> found = candidates.get(index);
            for (int option = 0; option < found.size(); option++) {
                Product product = found.get(option);
                String per = PIECE.equals(ProductMeasures.baseCode(product.getUnit())) ? PIECE : product.getUnit();
                options.add(entry("id", option + 1, "name", product.getName(), "brand", product.getBrand(),
                        "per", per, "measures", measures(product)));
            }
            entries.add(entry("id", index, "name", ingredient.name(), "amount", ingredient.amount(),
                    "unit", ingredient.unit(), "grams", ingredient.grams(), "candidates", options));
        }
        return Map.of("ingredients", entries);
    }

    private static Map<String, Double> measures(Product product) {
        return Stream.concat(product.getMeasures().stream(), product.getGenericMeasures().stream())
                .collect(Collectors.toMap(Measure::code, Measure::baseAmount, (first, second) -> first,
                        LinkedHashMap::new));
    }

    private Map<Integer, Product> searchOff(List<ExtractedIngredient> ingredients, List<Integer> unmatched,
                                            ProviderRequests aiRequests) {
        List<Integer> searched = unmatched.stream().limit(MAX_OFF_SEARCHES).toList();
        if (searched.isEmpty() || !enoughTime(aiRequests.timeLeft(), MIN_OFF_TIME)) {
            return Map.of();
        }
        Map<Integer, List<OffProduct>> found = new LinkedHashMap<>();
        try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
            Map<Integer, Future<List<OffProduct>>> searches = new LinkedHashMap<>();
            for (int index : searched) {
                String query = ingredients.get(index).search();
                searches.put(index, executor.submit(() -> offLookupService.search(query)));
            }
            searches.forEach((index, search) -> {
                List<OffProduct> products = result(search);
                if (!products.isEmpty()) {
                    found.put(index, products);
                }
            });
        }
        if (found.isEmpty()) {
            return Map.of();
        }
        Map<Integer, IngredientChoice> choices = ask(OFF_PROMPT, offRequest(ingredients, found), aiRequests);
        if (choices == null) {
            return Map.of();
        }
        Map<Integer, Product> chosen = new LinkedHashMap<>();
        found.forEach((index, products) -> {
            IngredientChoice choice = choices.get(index);
            OffProduct product = choice == null ? null : candidate(products, choice.product());
            if (product != null) {
                chosen.put(index, offLookupService.keep(product));
            }
        });
        return chosen;
    }

    private static boolean enoughTime(Duration timeLeft, Duration needed) {
        return timeLeft == null || timeLeft.compareTo(needed) >= 0;
    }

    private static List<OffProduct> result(Future<List<OffProduct>> search) {
        try {
            return search.get();
        } catch (ExecutionException exception) {
            log.warn("Open Food Facts search for an ingredient failed", exception.getCause());
            return List.of();
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return List.of();
        }
    }

    private static Map<String, Object> offRequest(List<ExtractedIngredient> ingredients,
                                                  Map<Integer, List<OffProduct>> found) {
        List<Map<String, Object>> entries = new ArrayList<>();
        found.forEach((index, products) -> {
            ExtractedIngredient ingredient = ingredients.get(index);
            List<Map<String, Object>> options = new ArrayList<>();
            for (int option = 0; option < products.size(); option++) {
                OffProduct product = products.get(option);
                options.add(entry("id", option + 1, "name", product.name(), "brand", product.brand(),
                        "kcal", product.kcal()));
            }
            entries.add(entry("id", index, "name", ingredient.name(), "amount", ingredient.amount(),
                    "unit", ingredient.unit(), "candidates", options));
        });
        return Map.of("ingredients", entries);
    }

    private Product estimatedProduct(IngredientChoice.Estimate estimate, ExtractedIngredient ingredient) {
        String name = IngredientNames.capitalize(estimate.name().isEmpty() ? ingredient.name() : estimate.name());
        String unit = PER_MILLILITERS.equals(estimate.per()) ? PER_MILLILITERS : PER_GRAMS;
        if (!NutritionValidator.check(name, estimate.kcal(), estimate.protein(), estimate.fat(), estimate.carbs(),
                unit, null).isValid()) {
            return null;
        }
        Product product = new Product();
        product.setName(name.length() > MAX_NAME_LENGTH ? name.substring(0, MAX_NAME_LENGTH).trim() : name);
        product.setKcal(estimate.kcal());
        product.setProtein(estimate.protein());
        product.setFat(estimate.fat());
        product.setCarbs(estimate.carbs());
        product.setUnit(unit);
        product.setSource(ProductSource.USER);
        product.setStatus(ProductStatus.PENDING);
        Map<String, MeasureKind> kinds = measureKindRepository.findAllById(estimate.measures().keySet()).stream()
                .collect(Collectors.toMap(MeasureKind::getCode, Function.identity()));
        estimate.measures().forEach((code, grams) -> {
            MeasureKind kind = kinds.get(code);
            double rounded = Math.round(grams * 10) / 10.0;
            if (ESTIMATE_MEASURES.contains(code) && kind != null && rounded > 0 && rounded <= kind.getMaxBaseAmount()) {
                product.addMeasure(kind, rounded);
            }
        });
        return product;
    }

    private static <T> T first(List<T> found) {
        return found.isEmpty() ? null : found.getFirst();
    }

    private static <T> T candidate(List<T> found, Integer id) {
        return id == null || id < 1 || id > found.size() ? null : found.get(id - 1);
    }

    private static ImportedIngredient withoutProduct(ExtractedIngredient ingredient) {
        return new ImportedIngredient(ingredient.name(), ingredient.amount(), ingredient.unit(), null, false,
                ingredient.search(), List.of(), ingredient.section());
    }

    private static ImportedIngredient withProduct(ExtractedIngredient ingredient, Product product, Double amount,
                                                  String unit, boolean estimated) {
        if (product.nutritionFactor(ingredient.unit(), ingredient.amount()) != null) {
            return imported(ingredient, ingredient.amount(), ingredient.unit(), product, estimated);
        }
        if (amount != null && amount > 0 && unit != null && product.nutritionFactor(unit, amount) != null) {
            double rounded = Math.round(Math.min(amount, ExtractedRecipeParser.MAX_AMOUNT) * 10) / 10.0;
            return imported(ingredient, Math.max(0.1, rounded), unit, product, estimated);
        }
        String baseCode = ProductMeasures.baseCode(product.getUnit());
        double baseAmount = PIECE.equals(baseCode) ? 1 : baseAmount(ingredient);
        return imported(ingredient, baseAmount, baseCode, product, estimated);
    }

    private static ImportedIngredient imported(ExtractedIngredient ingredient, double amount, String unit,
                                               Product product, boolean estimated) {
        return new ImportedIngredient(ingredient.name(), amount, unit, product, estimated, ingredient.search(), List.of(),
                ingredient.section());
    }

    private static double baseAmount(ExtractedIngredient ingredient) {
        if (ingredient.grams() != null) {
            return ingredient.grams();
        }
        return "g".equals(ingredient.unit()) || "ml".equals(ingredient.unit()) ? ingredient.amount() : 100;
    }

    private static Map<String, Object> entry(Object... keysAndValues) {
        Map<String, Object> entry = new LinkedHashMap<>();
        for (int index = 0; index < keysAndValues.length; index += 2) {
            entry.put((String) keysAndValues[index], keysAndValues[index + 1]);
        }
        return entry;
    }
}
