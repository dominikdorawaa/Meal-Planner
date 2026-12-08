package com.calendories.server.recipeimport;

import com.calendories.server.TestcontainersConfiguration;
import com.calendories.server.auth.JwtService;
import com.calendories.server.off.OffLookupService;
import com.calendories.server.product.Product;
import com.calendories.server.recipe.CookingAppliance;
import com.calendories.server.recipe.OvenMode;
import com.calendories.server.recipe.RecipeImageStorage;
import com.calendories.server.recipe.RecipeImageType;
import com.calendories.server.recipe.RecipeStep;
import com.calendories.server.user.User;
import com.calendories.server.user.UserRepository;
import com.calendories.server.user.UserRole;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "recipe-import.app-daily-limit=100000")
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class RecipeImportIntegrationTest {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n', 0, 0};

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private UserRepository userRepository;

    @MockitoBean
    private RecipeReader reader;

    @MockitoBean
    private RecipeImageStorage storage;

    @Autowired
    private RecipeImportAttemptRepository attempts;

    @MockitoSpyBean
    private IngredientMatcher matcher;

    @MockitoBean
    private OpenRouterChat chat;

    @MockitoBean
    private OffLookupService offLookupService;

    @AfterEach
    void clearAttempts() {
        attempts.deleteAll();
    }

    private User saveUser() {
        User user = new User();
        user.setEmail("importer-" + UUID.randomUUID() + "@example.com");
        user.setPasswordHash("hash");
        user.setRole(UserRole.USER);
        return userRepository.save(user);
    }

    private String bearer(User user) {
        return "Bearer " + jwtService.generateToken(user.getId(), user.getEmail());
    }

    private static ExtractedRecipe omelette(int dishPhoto) {
        return new ExtractedRecipe("Omlet", 2, 15, 180, 25, OvenMode.FAN, CookingAppliance.OVEN, List.of(
                new ExtractedIngredient("Jajka", "Jajko", 3, "piece", 150.0, "Omlet"),
                new ExtractedIngredient("Pasta xqzv", "xqzvxqzv", 1, "tbsp", 18.0, "Do podania")),
                List.of(new RecipeStep(null, "Roztrzep jajka.")), dishPhoto);
    }

    private MockMultipartHttpServletRequestBuilder importText(User user, String text) {
        MockMultipartHttpServletRequestBuilder request = multipart("/api/recipe-imports");
        request.param("text", text).header(HttpHeaders.AUTHORIZATION, bearer(user));
        return request;
    }

    @Test
    void returnsVariantsOfMatchedProducts() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0)));
        Product egg = new Product();
        egg.setName("Jajko L");
        doReturn(List.of(
                new ImportedIngredient("Jajka", 3, "piece", null, false, "Jajko",
                        List.of(new ImportedVariant("M", 3, "piece", egg), new ImportedVariant("L", 180, "g", egg))),
                new ImportedIngredient("Pasta xqzv", 1, "tbsp", null, false, "xqzvxqzv", null)))
                .when(matcher).match(any(), anyString(), any(), any());

        mockMvc.perform(importText(user, "Omlet"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recipes[0].ingredients[0].variants[1].label").value("L"))
                .andExpect(jsonPath("$.recipes[0].ingredients[0].variants[1].amount").value(180.0))
                .andExpect(jsonPath("$.recipes[0].ingredients[0].variants[1].unit").value("g"))
                .andExpect(jsonPath("$.recipes[0].ingredients[0].variants[1].product.name").value("Jajko L"))
                .andExpect(jsonPath("$.recipes[0].ingredients[1].variants").isEmpty());
    }

    @Test
    void importsRecipeFromTextAndMatchesProducts() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0)));

        mockMvc.perform(importText(user, "Omlet z 3 jajek"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recipes[0].name").value("Omlet"))
                .andExpect(jsonPath("$.recipes[0].portions").value(2.0))
                .andExpect(jsonPath("$.recipes[0].prep_time").value(15))
                .andExpect(jsonPath("$.recipes[0].oven_temperature").value(180))
                .andExpect(jsonPath("$.recipes[0].oven_time").value(25))
                .andExpect(jsonPath("$.recipes[0].oven_mode").value("FAN"))
                .andExpect(jsonPath("$.recipes[0].appliance").value("OVEN"))
                .andExpect(jsonPath("$.recipes[0].steps[0].text").value("Roztrzep jajka."))
                .andExpect(jsonPath("$.recipes[0].image_url").value(nullValue()))
                .andExpect(jsonPath("$.recipes[0].ingredients[0].name").value("Jajka"))
                .andExpect(jsonPath("$.recipes[0].ingredients[0].product.name").value("Jajko"))
                .andExpect(jsonPath("$.recipes[0].ingredients[0].section").value("Omlet"))
                .andExpect(jsonPath("$.recipes[0].ingredients[1].name").value("Pasta xqzv"))
                .andExpect(jsonPath("$.recipes[0].ingredients[1].section").value("Do podania"))
                .andExpect(jsonPath("$.recipes[0].ingredients[1].amount").value(1.0))
                .andExpect(jsonPath("$.recipes[0].ingredients[1].unit").value("tbsp"))
                .andExpect(jsonPath("$.recipes[0].ingredients[1].product").value(nullValue()))
                .andExpect(jsonPath("$.quota.remaining").value(4))
                .andExpect(jsonPath("$.quota.limit").value(5));

        ArgumentCaptor<ImportSource> source = ArgumentCaptor.forClass(ImportSource.class);
        verify(reader).read(source.capture(), eq(Locale.forLanguageTag("pl")));
        assertThat(source.getValue().text()).isEqualTo("Omlet z 3 jajek");
        assertThat(source.getValue().hasImage()).isFalse();
        ArgumentCaptor<ProviderRequests> requests = ArgumentCaptor.forClass(ProviderRequests.class);
        verify(matcher).match(any(), anyString(), any(), requests.capture());
        assertThat(requests.getValue().timeLeft())
                .isPositive()
                .isLessThanOrEqualTo(RecipeImportService.TIME_BUDGET);
    }

    @Test
    void estimatesUnknownIngredientsAndCountsTheExtraAiRequests() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0), omelette(0)));
        when(chat.configured()).thenReturn(true);
        when(chat.complete(anyString(), any(), any())).thenReturn("{\"ingredients\": [{\"id\": 0, \"product\": 1, "
                + "\"amount\": 3, \"unit\": \"piece\"}, {\"id\": 1, \"estimate\": {\"name\": \"Pasta xqzv\", "
                + "\"kcal\": 210, \"protein\": 4, \"fat\": 1.5, \"carbs\": 45, \"measures\": {\"tbsp\": 18}, "
                + "\"amount\": 1, \"unit\": \"tbsp\"}}, {\"id\": 2, \"product\": 1}, {\"id\": 3}]}");
        when(offLookupService.search(anyString())).thenReturn(List.of());

        mockMvc.perform(importText(user, "Dwa omlety"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recipes[0].ingredients[0].product.name").value("Jajko"))
                .andExpect(jsonPath("$.recipes[0].ingredients[0].estimated").value(false))
                .andExpect(jsonPath("$.recipes[0].ingredients[1].estimated").value(true))
                .andExpect(jsonPath("$.recipes[0].ingredients[1].search").value("xqzvxqzv"))
                .andExpect(jsonPath("$.recipes[0].ingredients[1].product.id").value(nullValue()))
                .andExpect(jsonPath("$.recipes[0].ingredients[1].product.kcal").value(210.0))
                .andExpect(jsonPath("$.recipes[0].ingredients[1].product.measures[1].code").value("tbsp"))
                .andExpect(jsonPath("$.recipes[0].ingredients[1].product.measures[1].base_amount").value(18.0))
                .andExpect(jsonPath("$.recipes[0].ingredients[1].amount").value(1.0))
                .andExpect(jsonPath("$.recipes[1].ingredients[0].product.name").value("Jajko"))
                .andExpect(jsonPath("$.recipes[1].ingredients[1].product").value(nullValue()));

        verify(chat, times(1)).complete(anyString(), any(), any());
        assertThat(attempts.findAll()).extracting(RecipeImportAttempt::getStatus)
                .containsExactlyInAnyOrder(ImportAttemptStatus.SUCCEEDED, ImportAttemptStatus.EXTRA_REQUEST);
    }

    @Test
    void closesImportsForTheDayWhenMatchingHitsTheProviderLimit() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0)));
        when(chat.configured()).thenReturn(true);
        when(chat.complete(anyString(), any(), any()))
                .thenThrow(new RecipeReaderException(RecipeReaderException.Reason.DAILY_LIMIT, "limit"));

        mockMvc.perform(importText(user, "Omlet"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recipes[0].ingredients[0].product.name").value("Jajko"))
                .andExpect(jsonPath("$.quota.available").value(false));
    }

    @Test
    void readsRecipeInTheLanguageOfTheRequest() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0)));

        mockMvc.perform(importText(user, "Omelette").header(HttpHeaders.ACCEPT_LANGUAGE, "en"))
                .andExpect(status().isOk());

        verify(reader).read(any(), eq(Locale.ENGLISH));
    }

    @Test
    void keepsDishPhotoAsRecipeImage() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(1)));
        when(storage.store(anyString(), any(), anyString())).thenReturn("https://cdn.example.com/dish.png");

        mockMvc.perform(multipart("/api/recipe-imports")
                        .file(new MockMultipartFile("files", "dish.png", "image/png", PNG))
                        .header(HttpHeaders.AUTHORIZATION, bearer(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recipes[0].image_url").value("https://cdn.example.com/dish.png"));

        ArgumentCaptor<String> path = ArgumentCaptor.forClass(String.class);
        verify(storage).store(path.capture(), eq(PNG), eq("image/png"));
        assertThat(path.getValue()).matches(user.getId() + "/[0-9a-f-]{36}\\.png");
        ArgumentCaptor<ImportSource> source = ArgumentCaptor.forClass(ImportSource.class);
        verify(reader).read(source.capture(), any());
        assertThat(source.getValue().images()).singleElement().satisfies(image -> {
            assertThat(image.content()).isEqualTo(PNG);
            assertThat(image.type()).isEqualTo(RecipeImageType.PNG);
        });
    }

    @Test
    void readsSeveralPhotosTogetherAndKeepsTheDishPhoto() throws Exception {
        User user = saveUser();
        byte[] dish = Arrays.copyOf(PNG, PNG.length + 1);
        when(reader.read(any(), any())).thenReturn(List.of(omelette(2)));
        when(storage.store(anyString(), any(), anyString())).thenReturn("https://cdn.example.com/dish.png");

        mockMvc.perform(multipart("/api/recipe-imports")
                        .file(new MockMultipartFile("files", "page.png", "image/png", PNG))
                        .file(new MockMultipartFile("files", "dish.png", "image/png", dish))
                        .file(new MockMultipartFile("files", "empty.png", "image/png", new byte[0]))
                        .header(HttpHeaders.AUTHORIZATION, bearer(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recipes[0].image_url").value("https://cdn.example.com/dish.png"));

        verify(storage).store(anyString(), eq(dish), eq("image/png"));
        ArgumentCaptor<ImportSource> source = ArgumentCaptor.forClass(ImportSource.class);
        verify(reader).read(source.capture(), any());
        assertThat(source.getValue().images()).hasSize(2);
    }

    @Test
    void ignoresDishPhotoNumberOutsideTheSentPhotos() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(2)));

        mockMvc.perform(multipart("/api/recipe-imports")
                        .file(new MockMultipartFile("files", "dish.png", "image/png", PNG))
                        .header(HttpHeaders.AUTHORIZATION, bearer(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recipes[0].image_url").value(nullValue()));

        verify(storage, never()).store(anyString(), any(), anyString());
    }

    @Test
    void rejectsTooManyPhotos() throws Exception {
        User user = saveUser();
        MockMultipartHttpServletRequestBuilder request = multipart("/api/recipe-imports");
        for (int index = 0; index <= RecipeImportService.MAX_IMAGES; index++) {
            request.file(new MockMultipartFile("files", "page.png", "image/png", PNG));
        }

        mockMvc.perform(request.header(HttpHeaders.AUTHORIZATION, bearer(user)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Możesz dodać maksymalnie 5 zdjęć naraz."));
        verify(reader, never()).read(any(), any());
    }

    @Test
    void rejectsPhotosThatAreTooLargeTogether() throws Exception {
        User user = saveUser();
        MockMultipartHttpServletRequestBuilder request = multipart("/api/recipe-imports");
        for (int index = 0; index < 3; index++) {
            request.file(new MockMultipartFile("files", "page.png", "image/png", Arrays.copyOf(PNG, 4 * 1024 * 1024)));
        }

        mockMvc.perform(request.header(HttpHeaders.AUTHORIZATION, bearer(user)))
                .andExpect(status().isPayloadTooLarge())
                .andExpect(jsonPath("$.error").value("Zdjęcia są razem za duże. Maksymalny łączny rozmiar to 10 MB."));
        verify(reader, never()).read(any(), any());
    }

    @Test
    void skipsPhotoWhenItCannotBeStored() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(1)));
        when(storage.store(anyString(), any(), anyString())).thenThrow(new IllegalStateException("storage down"));

        mockMvc.perform(multipart("/api/recipe-imports")
                        .file(new MockMultipartFile("files", "dish.png", "image/png", PNG))
                        .header(HttpHeaders.AUTHORIZATION, bearer(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recipes[0].image_url").value(nullValue()));
    }

    @Test
    void doesNotStoreTextImportAsPhotoOrPhotoForSeveralRecipes() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(1)));

        mockMvc.perform(importText(user, "Omlet"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recipes[0].image_url").value(nullValue()));

        when(reader.read(any(), any())).thenReturn(List.of(omelette(1), omelette(1)));
        mockMvc.perform(multipart("/api/recipe-imports")
                        .file(new MockMultipartFile("files", "dish.png", "image/png", PNG))
                        .header(HttpHeaders.AUTHORIZATION, bearer(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recipes.length()").value(2))
                .andExpect(jsonPath("$.recipes[0].image_url").value(nullValue()));

        verify(storage, never()).store(anyString(), any(), anyString());
    }

    @Test
    void doesNotCountImportWithoutRecipe() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of());

        mockMvc.perform(importText(user, "Zdjęcie kota"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.error").value("Nie znaleźliśmy tu przepisu. Spróbuj z innym zdjęciem albo tekstem."));

        mockMvc.perform(get("/api/recipe-imports/quota").header(HttpHeaders.AUTHORIZATION, bearer(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.remaining").value(5))
                .andExpect(jsonPath("$.available").value(true))
                .andExpect(jsonPath("$.resets_at").isString());
    }

    @Test
    void blocksImportsAfterDailyLimit() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0)));
        for (int i = 0; i < 5; i++) {
            mockMvc.perform(importText(user, "Omlet")).andExpect(status().isOk());
        }

        mockMvc.perform(importText(user, "Omlet"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error").value("Wykorzystano dzisiejsze importy."));
    }

    @Test
    void reportsBusyProviderWithoutCountingImport() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any()))
                .thenThrow(new RecipeReaderException(RecipeReaderException.Reason.BUSY, "busy"));

        mockMvc.perform(importText(user, "Omlet"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("Import jest chwilowo przeciążony. Spróbuj za chwilę."));
        mockMvc.perform(get("/api/recipe-imports/quota").header(HttpHeaders.AUTHORIZATION, bearer(user)))
                .andExpect(jsonPath("$.remaining").value(5));
    }

    @Test
    void doesNotCountBusyProviderTowardsTheSharedLimit() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any()))
                .thenThrow(new RecipeReaderException(RecipeReaderException.Reason.BUSY, "busy"));

        mockMvc.perform(importText(user, "Omlet")).andExpect(status().isServiceUnavailable());

        assertThat(attempts.findAll()).extracting(RecipeImportAttempt::getStatus)
                .containsExactly(ImportAttemptStatus.PROVIDER_REJECTED);
    }

    @Test
    void stopsUserAfterTooManyFailedAttempts() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of());
        for (int i = 0; i < 10; i++) {
            mockMvc.perform(importText(user, "Kot")).andExpect(status().isUnprocessableContent());
        }

        mockMvc.perform(importText(user, "Kot"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error").value("Za dużo nieudanych prób na dziś. Spróbuj jutro."));
        verify(reader, times(10)).read(any(), any());
    }

    @Test
    void countsImportAsFailedWhenMatchingBreaks() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0)));
        doThrow(new IllegalStateException("search down")).when(matcher).match(any(), anyString(), any(), any());

        mockMvc.perform(importText(user, "Zupa")).andExpect(status().is5xxServerError());

        assertThat(attempts.findAll()).extracting(RecipeImportAttempt::getStatus)
                .containsExactly(ImportAttemptStatus.FAILED);
        mockMvc.perform(get("/api/recipe-imports/quota").header(HttpHeaders.AUTHORIZATION, bearer(user)))
                .andExpect(jsonPath("$.remaining").value(5));
    }

    @Test
    void reportsFailedReading() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any()))
                .thenThrow(new RecipeReaderException(RecipeReaderException.Reason.FAILED, "broken"));

        mockMvc.perform(importText(user, "Omlet"))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error").value("Nie udało się odczytać przepisu. Spróbuj ponownie."));
    }

    @Test
    void reportsMissingConfiguration() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any()))
                .thenThrow(new RecipeReaderException(RecipeReaderException.Reason.NOT_CONFIGURED, "no key"));

        mockMvc.perform(importText(user, "Omlet"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("Import przepisów jest niedostępny."));
    }

    @Test
    void closesImportForTodayWhenProviderLimitIsReached() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any()))
                .thenThrow(new RecipeReaderException(RecipeReaderException.Reason.DAILY_LIMIT, "limit"));

        mockMvc.perform(importText(user, "Omlet"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("Import jest dziś niedostępny. Spróbuj jutro."));
        mockMvc.perform(get("/api/recipe-imports/quota").header(HttpHeaders.AUTHORIZATION, bearer(user)))
                .andExpect(jsonPath("$.available").value(false));
        mockMvc.perform(importText(user, "Omlet"))
                .andExpect(status().isServiceUnavailable());

        verify(reader).read(any(), any());
    }

    @Test
    void rejectsMissingSource() throws Exception {
        User user = saveUser();

        mockMvc.perform(importText(user, "   "))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Dodaj zdjęcie albo wklej tekst przepisu."));
        mockMvc.perform(multipart("/api/recipe-imports")
                        .file(new MockMultipartFile("files", "empty.png", "image/png", new byte[0]))
                        .header(HttpHeaders.AUTHORIZATION, bearer(user)))
                .andExpect(status().isBadRequest());
        verify(reader, never()).read(any(), any());
    }

    @Test
    void rejectsTooLongText() throws Exception {
        User user = saveUser();

        mockMvc.perform(importText(user, "a".repeat(RecipeImportService.MAX_TEXT_LENGTH + 1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Tekst przepisu jest za długi. Maksymalnie 20 000 znaków."));
    }

    @Test
    void rejectsUnsupportedAndTooLargeImages() throws Exception {
        User user = saveUser();

        mockMvc.perform(multipart("/api/recipe-imports")
                        .file(new MockMultipartFile("files", "doc.pdf", "application/pdf", "%PDF-1.4".getBytes()))
                        .header(HttpHeaders.AUTHORIZATION, bearer(user)))
                .andExpect(status().isUnsupportedMediaType());

        byte[] large = new byte[(int) RecipeImportService.MAX_IMAGE_BYTES + 1];
        System.arraycopy(PNG, 0, large, 0, PNG.length);
        mockMvc.perform(multipart("/api/recipe-imports")
                        .file(new MockMultipartFile("files", "big.png", "image/png", large))
                        .header(HttpHeaders.AUTHORIZATION, bearer(user)))
                .andExpect(status().isPayloadTooLarge());
        verify(reader, never()).read(any(), any());
    }

    @Test
    void requiresSignedInUser() throws Exception {
        mockMvc.perform(multipart("/api/recipe-imports").param("text", "Omlet"))
                .andExpect(status().is4xxClientError());
        mockMvc.perform(get("/api/recipe-imports/quota"))
                .andExpect(status().is4xxClientError());
    }
}
