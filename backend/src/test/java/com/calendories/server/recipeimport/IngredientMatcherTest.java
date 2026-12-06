package com.calendories.server.recipeimport;

import com.calendories.server.off.OffLookupService;
import com.calendories.server.off.OffProduct;
import com.calendories.server.product.ExtraNutrients;
import com.calendories.server.product.Measure;
import com.calendories.server.product.MeasureKind;
import com.calendories.server.product.MeasureKindRepository;
import com.calendories.server.product.Product;
import com.calendories.server.product.ProductFilters;
import com.calendories.server.product.ProductPage;
import com.calendories.server.product.ProductService;
import com.calendories.server.product.ProductSource;
import com.calendories.server.product.ProductStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BooleanSupplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyIterable;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class IngredientMatcherTest {

    private static final String EMAIL = "cook@example.com";
    private static final Locale POLISH = Locale.forLanguageTag("pl");
    private static final ProviderRequests ALLOWED = requests(() -> true);
    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private final ProductService productService = mock(ProductService.class);
    private final OffLookupService offLookupService = mock(OffLookupService.class);
    private final MeasureKindRepository measureKindRepository = mock(MeasureKindRepository.class);
    private final OpenRouterChat chat = mock(OpenRouterChat.class);
    private final IngredientMatcher matcher = new IngredientMatcher(productService, offLookupService,
            measureKindRepository, chat);

    @BeforeEach
    void defaults() {
        when(productService.search(anyString(), any(ProductFilters.class), eq(0), anyInt(), eq(EMAIL)))
                .thenReturn(new ProductPage(List.of(), 0, 5, false));
        when(offLookupService.search(anyString())).thenReturn(List.of());
        when(measureKindRepository.findAllById(anyIterable()))
                .thenReturn(List.of(kind("piece", 5000), kind("tbsp", 100), kind("package", 5000)));
    }

    private void found(String query, Product... products) {
        when(productService.search(eq(query), any(ProductFilters.class), eq(0), eq(IngredientMatcher.CANDIDATES), eq(EMAIL)))
                .thenReturn(new ProductPage(List.of(products), 0, 5, false));
    }

    private void answers(String... contents) {
        when(chat.configured()).thenReturn(true);
        var stub = when(chat.complete(anyString(), any(), any()));
        for (String content : contents) {
            stub = stub.thenReturn(content);
        }
    }

    private static Product product(String name, String unit) {
        Product product = new Product();
        product.setName(name);
        product.setUnit(unit);
        product.setSource(ProductSource.OPEN_FOOD_FACTS);
        return product;
    }

    private static Product basic(String name, String unit) {
        Product product = product(name, unit);
        product.setSource(ProductSource.BASIC);
        return product;
    }

    private static MeasureKind kind(String code, double maxBaseAmount) {
        MeasureKind kind = new MeasureKind();
        kind.setCode(code);
        kind.setMaxBaseAmount(maxBaseAmount);
        kind.setMaxAmount(100.0);
        return kind;
    }

    private static OffProduct offProduct(String code, String name) {
        return new OffProduct(code, name, "Brand", 300.0, 5.0, 2.0, 60.0, ExtraNutrients.NONE, "", true, null);
    }

    private static ProviderRequests requests(BooleanSupplier reserve) {
        return requests(reserve, Duration.ofSeconds(20));
    }

    private static ProviderRequests requests(BooleanSupplier reserve, Duration timeLeft) {
        return new ProviderRequests() {
            @Override
            public boolean reserve() {
                return reserve.getAsBoolean();
            }

            @Override
            public void dailyLimitReached() {
            }

            @Override
            public Duration timeLeft() {
                return timeLeft;
            }
        };
    }

    private List<ImportedIngredient> match(ProviderRequests aiRequest, ExtractedIngredient... ingredients) {
        return matcher.match(Arrays.asList(ingredients), EMAIL, POLISH, aiRequest);
    }

    private ImportedIngredient matchOne(ExtractedIngredient ingredient) {
        return match(ALLOWED, ingredient).getFirst();
    }

    private static ImportedIngredient imported(String name, double amount, String unit, Product product, String search) {
        return new ImportedIngredient(name, amount, unit, product, false, search, List.of());
    }

    private JsonNode sentRequest(int call) {
        ArgumentCaptor<Object> request = ArgumentCaptor.forClass(Object.class);
        verify(chat, times(call + 1)).complete(anyString(), request.capture(), any());
        return MAPPER.readTree((String) request.getAllValues().get(call));
    }

    @Test
    void passesTimeLeftToTheModel() {
        answers("{\"ingredients\": [{\"id\": 0, \"product\": null}]}");

        match(requests(() -> true, Duration.ofSeconds(12)), new ExtractedIngredient("Sól", "sól", 1, "pinch", 1.0));

        verify(chat).complete(anyString(), any(), eq(Duration.ofSeconds(12)));
    }

    @Test
    void skipsTheModelWhenTooLittleTimeIsLeft() {
        Product salt = basic("Sól", "100g");
        found("sól", salt);
        answers("{\"ingredients\": [{\"id\": 0, \"product\": null}]}");
        AtomicBoolean reserved = new AtomicBoolean();

        List<ImportedIngredient> matched = match(requests(() -> {
            reserved.set(true);
            return true;
        }, Duration.ofSeconds(2)),
                new ExtractedIngredient("Sól", "sól", 1, "pinch", 1.0));

        assertThat(matched.getFirst().product()).isSameAs(salt);
        assertThat(reserved).isFalse();
        verify(chat, never()).complete(anyString(), any(), any());
    }

    @Test
    void skipsOpenFoodFactsWhenTooLittleTimeIsLeft() {
        answers("{\"ingredients\": [{\"id\": 0, \"product\": null}]}");

        List<ImportedIngredient> matched = match(requests(() -> true, Duration.ofSeconds(5)),
                new ExtractedIngredient("Pasta gochujang", "gochujang", 2, "tbsp", 36.0));

        assertThat(matched.getFirst().product()).isNull();
        verify(offLookupService, never()).search(anyString());
        verify(chat, times(1)).complete(anyString(), any(), any());
    }

    @Test
    void keepsAmountWithoutProductWhenNothingIsFound() {
        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Pasta gochujang", "gochujang", 2, "tbsp", 36.0, "Sos"));

        assertThat(ingredient).isEqualTo(new ImportedIngredient("Pasta gochujang", 2, "tbsp", null, false, "gochujang",
                List.of(), "Sos"));
    }

    @Test
    void keepsUnitThatTheProductSupportsWithoutAi() {
        Product flour = product("Mąka pszenna", "100g");
        found("mąka", flour);

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Mąka", "mąka", 250, "g", 250.0));

        assertThat(ingredient).isEqualTo(imported("Mąka", 250, "g", flour, "mąka"));
        verify(chat, never()).complete(anyString(), any(), any());
    }

    @Test
    void usesEstimatedGramsWhenProductHasNoSuchMeasure() {
        Product butter = product("Masło", "100g");
        found("masło", butter);

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Masło", "masło", 2, "slice", 20.0));

        assertThat(ingredient).isEqualTo(imported("Masło", 20.0, "g", butter, "masło"));
    }

    @Test
    void usesMillilitresForLiquids() {
        Product milk = product("Mleko", "100ml");
        found("mleko", milk);

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Mleko", "mleko", 1, "slice", 250.0));

        assertThat(ingredient).isEqualTo(imported("Mleko", 250.0, "ml", milk, "mleko"));
    }

    @Test
    void usesHundredGramsWhenWeightIsUnknown() {
        Product sugar = product("Cukier", "100g");
        found("cukier", sugar);

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Cukier", "cukier", 1, "slice", null));

        assertThat(ingredient).isEqualTo(imported("Cukier", 100, "g", sugar, "cukier"));
    }

    @Test
    void usesOnePieceForProductsCountedInPieces() {
        Product bun = product("Bułka", "pc");
        found("bułka", bun);

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Bułka", "bułka", 80, "g", 80.0));

        assertThat(ingredient).isEqualTo(imported("Bułka", 1, "piece", bun, "bułka"));
    }

    @Test
    void keepsPiecesForProductsCountedInPieces() {
        Product bun = product("Bułka", "pc");
        found("bułka", bun);

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Bułki", "bułka", 3, "piece", null));

        assertThat(ingredient).isEqualTo(imported("Bułki", 3, "piece", bun, "bułka"));
    }

    @Test
    void doesNotAskAiWhenTheDailyLimitIsUsedUp() {
        Product flour = product("Mąka pszenna", "100g");
        found("mąka", flour);
        when(chat.configured()).thenReturn(true);

        List<ImportedIngredient> ingredients = match(requests(() -> false), new ExtractedIngredient("Mąka", "mąka", 250, "g", 250.0));

        assertThat(ingredients).containsExactly(imported("Mąka", 250, "g", flour, "mąka"));
        verify(chat, never()).complete(anyString(), any(), any());
    }

    @Test
    void letsAiChooseTheCandidateAndKeepsTheRecipeUnit() {
        Product branded = product("Oliwa z oliwek Monini", "100ml");
        Product oil = basic("Oliwa z oliwek", "100ml");
        oil.addMeasure(kind("tbsp", 100), 14);
        found("oliwa", branded, oil);
        answers("{\"ingredients\": [{\"id\": 0, \"product\": 1, \"amount\": 2.04, \"unit\": \"tbsp\"}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Oliwa", "oliwa", 30, "ml", 30.0));

        assertThat(ingredient).isEqualTo(imported("Oliwa", 30, "ml", oil, "oliwa"));
        JsonNode sent = sentRequest(0).path("ingredients").path(0);
        assertThat(sent.path("candidates").path(0).path("name").asString()).isEqualTo("Oliwa z oliwek");
        assertThat(sent.path("candidates").path(0).path("measures").path("tbsp").asDouble()).isEqualTo(14);
        assertThat(sent.path("candidates").path(1).path("per").asString()).isEqualTo("100ml");
    }

    @Test
    void offersOtherVariantsOfTheChosenProduct() {
        Product semi = basic("Mleko 2%", "100ml");
        Product full = product("Mleko 3,2%", "100ml");
        Product light = product("Mleko 0,5%", "100ml");
        Product chocolate = product("Mleko czekoladowe", "100ml");
        found("mleko", semi, full, light, chocolate);
        answers("{\"ingredients\": [{\"id\": 0, \"product\": 1, \"label\": \"2%\", \"amount\": 500, \"unit\": \"ml\","
                + " \"alternatives\": [{\"product\": 2, \"label\": \"3,2%\"}, {\"product\": 3, \"label\": \" \"}]}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Mleko", "mleko", 500, "ml", 500.0, "Krem"));

        assertThat(ingredient.product()).isSameAs(semi);
        assertThat(ingredient.section()).isEqualTo("Krem");
        assertThat(ingredient.variants()).containsExactly(
                new ImportedVariant("2%", 500, "ml", semi),
                new ImportedVariant("3,2%", 500, "ml", full),
                new ImportedVariant("Mleko 0,5%", 500, "ml", light));
        assertThat(IngredientMatcher.CHOOSE_PROMPT).contains("alternatives").contains("3,2%%");
    }

    @Test
    void convertsTheAmountForAVariantWithoutTheChosenMeasure() {
        Product milk = basic("Mleko 2%", "100ml");
        Product carton = product("Mleko w kartonie", "pc");
        found("mleko", milk, carton);
        answers("{\"ingredients\": [{\"id\": 0, \"product\": 1, \"amount\": 500, \"unit\": \"ml\","
                + " \"alternatives\": [{\"product\": 2, \"label\": \"karton\"}]}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Mleko", "mleko", 500, "ml", 500.0));

        assertThat(ingredient.variants()).containsExactly(
                new ImportedVariant("Mleko 2%", 500, "ml", milk),
                new ImportedVariant("Karton", 1, "piece", carton));
    }

    @Test
    void keepsTheRecipeAmountForEveryVariant() {
        Product flour = basic("Mąka pszenna", "100g");
        flour.addMeasure(kind("cup", 1000), 250);
        Product spelt = product("Mąka orkiszowa", "100g");
        spelt.addMeasure(kind("cup", 1000), 125);
        found("mąka", flour, spelt);
        answers("{\"ingredients\": [{\"id\": 0, \"product\": 1, \"amount\": 2, \"unit\": \"cup\","
                + " \"alternatives\": [{\"product\": 2, \"label\": \"orkiszowa\"}]}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Mąka", "mąka", 500, "g", 500.0));

        assertThat(ingredient.variants()).containsExactly(
                new ImportedVariant("Mąka pszenna", 500, "g", flour),
                new ImportedVariant("Orkiszowa", 500, "g", spelt));
    }

    @Test
    void skipsVariantsThatAreMissingRepeatedOrTheChosenOne() {
        Product a = basic("Ser 1", "100g");
        Product b = product("Ser 2", "100g");
        Product c = product("Ser 3", "100g");
        Product d = product("Ser 4", "100g");
        Product e = product("Ser 5", "100g");
        found("ser", a, b, c, d, e);
        answers("{\"ingredients\": [{\"id\": 0, \"product\": 1, \"amount\": 100, \"unit\": \"g\", \"alternatives\": ["
                + "{\"product\": 1}, {\"product\": 9}, {\"label\": \"bez id\"}, {\"product\": 2}, {\"product\": 2},"
                + " {\"product\": 3}, {\"product\": 4}, {\"product\": 5}]}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Ser", "ser", 100, "g", 100.0));

        assertThat(ingredient.variants()).extracting(ImportedVariant::product).containsExactly(a, b, c, d);
    }

    @Test
    void offersNoVariantsWithoutAlternativesOrAi() {
        Product flour = basic("Mąka", "100g");
        found("mąka", flour, product("Mąka orkiszowa", "100g"));
        answers("{\"ingredients\": [{\"id\": 0, \"product\": 1, \"amount\": 250, \"unit\": \"g\", \"alternatives\": [{\"product\": 1}]}]}");

        assertThat(matchOne(new ExtractedIngredient("Mąka", "mąka", 250, "g", 250.0)).variants()).isEmpty();
        assertThat(match(requests(() -> false), new ExtractedIngredient("Mąka", "mąka", 250, "g", 250.0))
                .getFirst().variants()).isEmpty();
    }

    @Test
    void offersOtherFoodsTheRecipeAllowsBeforeVariantsOfTheChosenOne() {
        Product white = basic("Ryż biały", "100g");
        Product brown = product("Ryż brązowy", "100g");
        Product parboiled = product("Ryż parboiled", "100g");
        Product millet = basic("Kasza jaglana", "100g");
        found("ryż", white, brown, parboiled);
        found("kasza jaglana", millet);
        answers("{\"ingredients\": [{\"id\": 0, \"product\": 1, \"label\": \"biały\", \"amount\": 100, \"unit\": \"g\","
                + " \"alternatives\": [{\"product\": 2, \"label\": \"brązowy\"}, {\"product\": 3, \"label\": \"parboiled\"}]},"
                + " {\"id\": 1, \"product\": 1, \"amount\": 120, \"unit\": \"g\"}]}");
        ExtractedIngredient rice = new ExtractedIngredient("Ryż", "ryż", 100, "g", 100.0, "Baza",
                List.of(new ExtractedIngredient.Alternative("Kasza jaglana", "kasza jaglana", 120.0, "g", 120.0)));

        List<ImportedIngredient> ingredients = match(ALLOWED, rice);

        assertThat(ingredients).hasSize(1);
        assertThat(ingredients.getFirst().product()).isSameAs(white);
        assertThat(ingredients.getFirst().variants()).containsExactly(
                new ImportedVariant("Ryż", 100, "g", white, "Ryż"),
                new ImportedVariant("Kasza jaglana", 120, "g", millet, "Kasza jaglana"),
                new ImportedVariant("Brązowy", 100, "g", brown, "Ryż"),
                new ImportedVariant("Parboiled", 100, "g", parboiled, "Ryż"));
        JsonNode asked = sentRequest(0).path("ingredients");
        assertThat(asked).hasSize(2);
        assertThat(asked.get(1).path("id").asInt()).isEqualTo(1);
        assertThat(asked.get(1).path("name").asString()).isEqualTo("Kasza jaglana");
        assertThat(asked.get(1).path("amount").asDouble()).isEqualTo(120);
    }

    @Test
    void skipsOtherFoodsWithoutAProductOrWithTheChosenOne() {
        Product rice = basic("Ryż", "100g");
        found("ryż", rice);
        found("komosa", rice);
        answers("{\"ingredients\": [{\"id\": 0, \"product\": 1, \"amount\": 100, \"unit\": \"g\"},"
                + " {\"id\": 1, \"product\": null}, {\"id\": 2, \"product\": 1}]}");
        ExtractedIngredient ingredient = new ExtractedIngredient("Ryż", "ryż", 100, "g", 100.0, null,
                List.of(new ExtractedIngredient.Alternative("Kasza", "kasza"),
                        new ExtractedIngredient.Alternative("Komosa", "komosa"),
                        new ExtractedIngredient.Alternative("Bulgur", "bulgur")));

        assertThat(matchOne(ingredient).variants()).isEmpty();
    }

    @Test
    void offersTheFirstProductOfOtherFoodsWithoutAi() {
        Product rice = basic("Ryż", "100g");
        Product millet = basic("Kasza jaglana", "100g");
        found("ryż", rice);
        found("kasza jaglana", millet);
        ExtractedIngredient ingredient = new ExtractedIngredient("Ryż", "ryż", 100, "g", 100.0, null,
                List.of(new ExtractedIngredient.Alternative("Kasza jaglana", "kasza jaglana")));

        assertThat(match(requests(() -> false), ingredient).getFirst().variants()).containsExactly(
                new ImportedVariant("Ryż", 100, "g", rice, "Ryż"),
                new ImportedVariant("Kasza jaglana", 100, "g", millet, "Kasza jaglana"));
    }

    @Test
    void convertsTheRecipeAmountOnlyWhenTheProductHasNoSuchUnit() {
        Product oil = basic("Oliwa z oliwek", "100ml");
        oil.addMeasure(kind("tbsp", 100), 14);
        found("oliwa", oil);
        answers("{\"ingredients\": [{\"id\": 0, \"product\": 1, \"amount\": 2.04, \"unit\": \"tbsp\"}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Oliwa", "oliwa", 2, "clove", 30.0));

        assertThat(ingredient).isEqualTo(imported("Oliwa", 2.0, "tbsp", oil, "oliwa"));
    }

    @Test
    void keepsMillilitresFromTheRecipeForAProductMeasuredInGrams() {
        Product milk = product("Mleko UHT", "100g");
        found("mleko", milk);
        answers("{\"ingredients\": [{\"id\": 0, \"product\": 1, \"amount\": 103, \"unit\": \"g\"}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Mleko", "mleko", 100, "ml", 103.0));

        assertThat(ingredient).isEqualTo(imported("Mleko", 100, "ml", milk, "mleko"));
    }

    @Test
    void describesPieceProductsForAi() {
        found("bułka", product("Bułka", "pc"));
        answers("{\"ingredients\": [{\"id\": 0, \"product\": 1, \"amount\": 2, \"unit\": \"piece\"}]}");

        matchOne(new ExtractedIngredient("Bułki", "bułka", 2, "piece", null));

        assertThat(sentRequest(0).path("ingredients").path(0).path("candidates").path(0).path("per").asString())
                .isEqualTo("piece");
    }

    @Test
    void keepsRecipeAmountWhenAiGivesAMeasureTheProductLacks() {
        Product flour = product("Mąka", "100g");
        found("mąka", flour);
        answers("{\"ingredients\": [{\"id\": 0, \"product\": 1, \"amount\": 2, \"unit\": \"bar\"}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Mąka", "mąka", 250, "g", 250.0));

        assertThat(ingredient).isEqualTo(imported("Mąka", 250, "g", flour, "mąka"));
    }

    @Test
    void capsTinyAndHugeAmountsFromAi() {
        Product flour = product("Mąka", "100g");
        found("mąka", flour);
        found("cukier", flour);
        answers("{\"ingredients\": [{\"id\": 0, \"product\": 1, \"amount\": 0.01, \"unit\": \"g\"},"
                + "{\"id\": 1, \"product\": 1, \"amount\": 99999, \"unit\": \"g\"}]}");

        List<ImportedIngredient> ingredients = match(ALLOWED, new ExtractedIngredient("Mąka", "mąka", 1, "clove", 1.0),
                new ExtractedIngredient("Cukier", "cukier", 1, "clove", 1.0));

        assertThat(ingredients).extracting(ImportedIngredient::amount).containsExactly(0.1, 5000.0);
    }

    @Test
    void fallsBackToTheFirstCandidateWhenAiAnswerIsBroken() {
        Product flour = product("Mąka", "100g");
        found("mąka", flour);
        when(chat.configured()).thenReturn(true);
        when(chat.complete(anyString(), any(), any()))
                .thenThrow(new RecipeReaderException(RecipeReaderException.Reason.BUSY, "busy"));

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Mąka", "mąka", 250, "g", 250.0));

        assertThat(ingredient).isEqualTo(imported("Mąka", 250, "g", flour, "mąka"));
        verify(offLookupService, never()).search(anyString());
    }

    @Test
    void reportsTheProviderDailyLimitAndStopsAsking() {
        Product flour = product("Mąka", "100g");
        found("mąka", flour);
        when(chat.configured()).thenReturn(true);
        when(chat.complete(anyString(), any(), any()))
                .thenThrow(new RecipeReaderException(RecipeReaderException.Reason.DAILY_LIMIT, "limit"));
        ProviderRequests requests = mock(ProviderRequests.class);
        when(requests.reserve()).thenReturn(true);
        when(requests.timeLeft()).thenReturn(Duration.ofSeconds(20));

        List<ImportedIngredient> ingredients = match(requests, new ExtractedIngredient("Mąka", "mąka", 250, "g", 250.0));

        assertThat(ingredients.getFirst().product()).isSameAs(flour);
        verify(requests).dailyLimitReached();
    }

    @Test
    void fallsBackToTheFirstCandidateWhenAiSkipsAnIngredient() {
        Product flour = product("Mąka", "100g");
        found("mąka", flour);
        answers("{\"ingredients\": [{\"product\": 1}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Mąka", "mąka", 250, "g", 250.0));

        assertThat(ingredient.product()).isSameAs(flour);
    }

    @Test
    void takesProductFromOpenFoodFactsWhenNoCandidateFits() {
        found("gochujang", product("Sos czosnkowy", "100g"));
        OffProduct paste = offProduct("5900000000015", "Pasta gochujang");
        when(offLookupService.search("gochujang")).thenReturn(List.of(offProduct("5900000000022", "Ketchup"), paste));
        Product saved = product("Pasta gochujang", "100g");
        when(offLookupService.keep(paste)).thenReturn(saved);
        answers("{\"ingredients\": [{\"id\": 0, \"product\": null}]}",
                "{\"ingredients\": [{\"id\": 0, \"product\": 2}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Pasta gochujang", "gochujang", 50, "g", 50.0));

        assertThat(ingredient).isEqualTo(imported("Pasta gochujang", 50, "g", saved, "gochujang"));
        JsonNode offRequest = sentRequest(1).path("ingredients").path(0);
        assertThat(offRequest.path("candidates").path(1).path("name").asString()).isEqualTo("Pasta gochujang");
        assertThat(offRequest.path("candidates").path(1).path("kcal").asDouble()).isEqualTo(300);
    }

    @Test
    void keepsOtherFoodsWhenTheFirstOneComesFromOpenFoodFacts() {
        OffProduct paste = offProduct("5900000000015", "Pasta gochujang");
        when(offLookupService.search("gochujang")).thenReturn(List.of(paste));
        Product saved = product("Pasta gochujang", "100g");
        when(offLookupService.keep(paste)).thenReturn(saved);
        Product sriracha = basic("Sos sriracha", "100g");
        found("sriracha", sriracha);
        answers("{\"ingredients\": [{\"id\": 0, \"product\": null}, {\"id\": 1, \"product\": 1}]}",
                "{\"ingredients\": [{\"id\": 0, \"product\": 1}]}");
        ExtractedIngredient ingredient = new ExtractedIngredient("Pasta gochujang", "gochujang", 50, "g", 50.0, null,
                List.of(new ExtractedIngredient.Alternative("Sos sriracha", "sriracha", 30.0, "g", 30.0)));

        assertThat(matchOne(ingredient).variants()).containsExactly(
                new ImportedVariant("Pasta gochujang", 50, "g", saved, "Pasta gochujang"),
                new ImportedVariant("Sos sriracha", 30, "g", sriracha, "Sos sriracha"));
        ArgumentCaptor<Object> request = ArgumentCaptor.forClass(Object.class);
        verify(chat, times(2)).complete(anyString(), request.capture(), any());
        assertThat(MAPPER.readTree((String) request.getAllValues().getFirst()).path("ingredients").path(1)
                .path("amount").asDouble()).isEqualTo(30);
    }

    @Test
    void searchesOpenFoodFactsForAtMostThreeIngredients() {
        answers("{\"ingredients\": [{\"id\": 0}, {\"id\": 1}, {\"id\": 2}, {\"id\": 3}]}");

        match(ALLOWED, new ExtractedIngredient("A", "a", 1, "g", 1.0), new ExtractedIngredient("B", "b", 1, "g", 1.0),
                new ExtractedIngredient("C", "c", 1, "g", 1.0), new ExtractedIngredient("D", "d", 1, "g", 1.0));

        verify(offLookupService, times(IngredientMatcher.MAX_OFF_SEARCHES)).search(anyString());
        verify(offLookupService, never()).search("d");
        verify(chat, times(1)).complete(anyString(), any(), any());
    }

    @Test
    void survivesAFailedOpenFoodFactsSearch() {
        when(offLookupService.search("a")).thenThrow(new IllegalStateException("down"));
        answers("{\"ingredients\": [{\"id\": 0}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("A", "a", 1, "g", 1.0));

        assertThat(ingredient.product()).isNull();
    }

    @Test
    void estimatesProductWhenOpenFoodFactsHasNoneEither() {
        when(offLookupService.search("gochujang")).thenReturn(List.of(offProduct("5900000000015", "Ketchup")));
        answers("{\"ingredients\": [{\"id\": 0, \"product\": null, \"estimate\": {\"name\": \"pasta gochujang\","
                        + " \"per\": \"100g\", \"kcal\": 210, \"protein\": 4, \"fat\": 1.5, \"carbs\": 45,"
                        + " \"measures\": {\"tbsp\": 18, \"piece\": 0, \"package\": 500, \"spoon\": 10},"
                        + " \"amount\": 2, \"unit\": \"tbsp\"}}]}",
                "{\"ingredients\": [{\"id\": 0, \"product\": null}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Gochujang", "gochujang", 2, "tbsp", 36.0));

        assertThat(ingredient.estimated()).isTrue();
        assertThat(ingredient.amount()).isEqualTo(2);
        assertThat(ingredient.unit()).isEqualTo("tbsp");
        Product product = ingredient.product();
        assertThat(product.getId()).isNull();
        assertThat(product.getName()).isEqualTo("Pasta gochujang");
        assertThat(product.getUnit()).isEqualTo("100g");
        assertThat(product.getKcal()).isEqualTo(210);
        assertThat(product.getStatus()).isEqualTo(ProductStatus.PENDING);
        assertThat(product.getSource()).isEqualTo(ProductSource.USER);
        assertThat(product.getMeasures()).extracting(Measure::code).containsExactly("g", "tbsp");
    }

    @Test
    void estimatesLiquidsPerHundredMillilitresAndUsesIngredientName() {
        answers("{\"ingredients\": [{\"id\": 0, \"estimate\": {\"name\": \"\", \"per\": \"100ml\", \"kcal\": 40,"
                + " \"protein\": 0, \"fat\": 0, \"carbs\": 10, \"amount\": 200, \"unit\": \"ml\"}}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Sok z yuzu", "yuzu", 200, "ml", 200.0));

        assertThat(ingredient.product().getName()).isEqualTo("Sok z yuzu");
        assertThat(ingredient.product().getUnit()).isEqualTo("100ml");
        assertThat(ingredient.amount()).isEqualTo(200);
        assertThat(ingredient.unit()).isEqualTo("ml");
    }

    @Test
    void shortensLongEstimatedNames() {
        String longName = "x".repeat(300);
        answers("{\"ingredients\": [{\"id\": 0, \"estimate\": {\"name\": \"" + longName + "\", \"kcal\": 40,"
                + " \"protein\": 1, \"fat\": 1, \"carbs\": 5}}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("X", "x", 10, "g", 10.0));

        assertThat(ingredient.product().getName()).hasSize(IngredientMatcher.MAX_NAME_LENGTH);
    }

    @Test
    void dropsEstimateWithImpossibleNutrition() {
        answers("{\"ingredients\": [{\"id\": 0, \"estimate\": {\"name\": \"Pasta\", \"kcal\": 50, \"protein\": 90,"
                + " \"fat\": 40, \"carbs\": 30, \"amount\": 1, \"unit\": \"tbsp\"}}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Pasta", "pasta", 1, "tbsp", 18.0));

        assertThat(ingredient).isEqualTo(imported("Pasta", 1, "tbsp", null, "pasta"));
    }

    @Test
    void usesEstimateWhenOpenFoodFactsChoiceIsNotAllowed() {
        when(offLookupService.search("gochujang")).thenReturn(List.of(offProduct("5900000000015", "Pasta gochujang")));
        answers("{\"ingredients\": [{\"id\": 0, \"estimate\": {\"name\": \"Pasta gochujang\", \"kcal\": 210,"
                + " \"protein\": 4, \"fat\": 1.5, \"carbs\": 45, \"amount\": 36, \"unit\": \"g\"}}]}");
        AtomicInteger calls = new AtomicInteger();

        List<ImportedIngredient> ingredients = match(requests(() -> calls.incrementAndGet() == 1),
                new ExtractedIngredient("Gochujang", "gochujang", 2, "tbsp", 36.0));

        assertThat(ingredients.getFirst().estimated()).isTrue();
        verify(offLookupService, never()).keep(any());
    }

    @Test
    void ignoresOpenFoodFactsChoiceOutsideTheCandidates() {
        when(offLookupService.search("gochujang")).thenReturn(List.of(offProduct("5900000000015", "Pasta gochujang")));
        answers("{\"ingredients\": [{\"id\": 0}]}", "{\"ingredients\": [{\"id\": 0, \"product\": 7}, {\"id\": 5}]}");

        ImportedIngredient ingredient = matchOne(new ExtractedIngredient("Gochujang", "gochujang", 2, "tbsp", 36.0));

        assertThat(ingredient.product()).isNull();
        verify(offLookupService, never()).keep(any());
    }

    @Test
    void sendsEveryIngredientOfEveryRecipeInOneRequest() {
        found("jajko", basic("Jajko", "100g"));
        answers("{\"ingredients\": [{\"id\": 0, \"product\": 1}, {\"id\": 1, \"product\": 1}]}");
        List<ExtractedIngredient> ingredients = new ArrayList<>(List.of(
                new ExtractedIngredient("Jajko", "jajko", 2, "piece", 100.0),
                new ExtractedIngredient("Jajka", "jajko", 3, "piece", 150.0)));

        List<ImportedIngredient> matched = matcher.match(ingredients, EMAIL, POLISH, ALLOWED);

        assertThat(matched).hasSize(2);
        assertThat(sentRequest(0).path("ingredients")).hasSize(2);
        ArgumentCaptor<String> prompt = ArgumentCaptor.forClass(String.class);
        verify(chat).complete(prompt.capture(), any(), any());
        assertThat(prompt.getValue()).contains("Polish");
    }
}
