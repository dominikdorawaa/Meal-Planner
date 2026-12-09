package com.mealories.server.recipeimport;

import com.mealories.server.TestcontainersConfiguration;
import com.mealories.server.auth.JwtService;
import com.mealories.server.off.OffLookupService;
import com.mealories.server.push.PushMessage;
import com.mealories.server.push.PushNotifier;
import com.mealories.server.recipe.CookingAppliance;
import com.mealories.server.recipe.OvenMode;
import com.mealories.server.recipe.RecipeImageStorage;
import com.mealories.server.recipe.RecipeImageType;
import com.mealories.server.recipe.RecipeRepository;
import com.mealories.server.recipe.RecipeStep;
import com.mealories.server.recipe.UploadMemory;
import com.mealories.server.user.User;
import com.mealories.server.user.UserRepository;
import com.mealories.server.user.UserRole;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.after;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {"recipe-import.app-daily-limit=100000", "uploads.max-wait=1s"})
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class RecipeImportJobsIntegrationTest {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n', 0, 0};
    private static final String JOBS = "/api/recipe-imports/jobs";
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private UserRepository userRepository;

    @MockitoSpyBean
    private RecipeImportRepository imports;

    @Autowired
    private RecipeImportAttemptRepository attempts;

    @MockitoSpyBean
    private RecipeImportQuota quota;

    @Autowired
    private RecipeRepository recipes;

    @Autowired
    private RecipeImportJobs jobs;

    @Autowired
    private UploadMemory uploadMemory;

    @MockitoBean
    private RecipeReader reader;

    @MockitoBean
    private RecipeImageStorage storage;

    @MockitoSpyBean
    private RecipeImportWorker worker;

    @MockitoSpyBean
    private IngredientMatcher matcher;

    @MockitoBean
    private OpenRouterChat chat;

    @MockitoBean
    private OffLookupService offLookupService;

    @MockitoBean
    private WebRecipeSource webSource;

    @MockitoBean
    private PushNotifier notifier;

    @AfterEach
    void clear() {
        imports.deleteAll();
        attempts.deleteAll();
    }

    @Test
    void importsInTheBackgroundAndKeepsTheResultForReview() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0), pancakes()));

        mockMvc.perform(submit(user, "Omlet i naleśniki"))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("QUEUED"))
                .andExpect(jsonPath("$.recipes").isEmpty());
        UUID id = imports.findAll().getFirst().getId();
        awaitFinished(user, id);

        mockMvc.perform(authorized(get(JOBS), user))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.imports", hasSize(1)))
                .andExpect(jsonPath("$.imports[0].status").value("READY"))
                .andExpect(jsonPath("$.imports[0].created_at").isNotEmpty())
                .andExpect(jsonPath("$.imports[0].recipes[0].index").value(0))
                .andExpect(jsonPath("$.imports[0].recipes[0].recipe.name").value("Omlet"))
                .andExpect(jsonPath("$.imports[0].recipes[0].recipe.oven_mode").value("FAN"))
                .andExpect(jsonPath("$.imports[0].recipes[0].recipe.ingredients[0].section").value("Omlet"))
                .andExpect(jsonPath("$.imports[0].recipes[1].recipe.name").value("Naleśniki"))
                .andExpect(jsonPath("$.quota.remaining").value(4));
        assertThat(attempts.findAll()).extracting(RecipeImportAttempt::getStatus)
                .containsExactly(ImportAttemptStatus.SUCCEEDED);
    }

    @Test
    void notifiesTheUserWhenTheImportIsReady() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0), pancakes()));

        UUID id = start(user, "Omlet i naleśniki");

        verify(notifier, timeout(5000)).send(user.getId(),
                new PushMessage("Przepis gotowy do sprawdzenia", "Omlet, Naleśniki", id));
    }

    @Test
    void doesNotNotifyAboutAFailedImport() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of());

        awaitFinished(user, start(user, "Lista zakupów"));

        verify(notifier, after(300).never()).send(any(), any());
    }

    @Test
    void showsTheMatchingStageWhileIngredientsAreMatched() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0)));
        AtomicReference<RecipeImportStatus> stage = new AtomicReference<>();
        doAnswer(invocation -> {
            stage.set(imports.findAll().getFirst().getStatus());
            return invocation.callRealMethod();
        }).when(matcher).match(any(), anyString(), any(), any());

        UUID id = start(user, "Omlet");
        awaitFinished(user, id);

        assertThat(stage.get()).isEqualTo(RecipeImportStatus.MATCHING);
        assertThat(imports.findById(id).orElseThrow().getStartedAt()).isNotNull();
    }

    @Test
    void keepsFailuresWithAReasonUntilDismissedAndLetsUndoTheDismissal() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of());

        UUID id = start(user, "Lista zakupów");
        awaitFinished(user, id);

        mockMvc.perform(authorized(get(JOBS + "/" + id), user))
                .andExpect(jsonPath("$.status").value("FAILED"))
                .andExpect(jsonPath("$.error").value("Nie znaleźliśmy tu przepisu. Spróbuj z innym zdjęciem albo tekstem."));
        mockMvc.perform(authorized(delete(JOBS + "/" + id), user)).andExpect(status().isNoContent());
        mockMvc.perform(authorized(get(JOBS), user)).andExpect(jsonPath("$.imports").isEmpty());
        mockMvc.perform(authorized(post(JOBS + "/" + id + "/restore"), user)).andExpect(status().isNoContent());
        mockMvc.perform(authorized(get(JOBS), user)).andExpect(jsonPath("$.imports", hasSize(1)));
    }

    @Test
    void reportsProviderProblemsAndCrashesAsFailures() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any()))
                .thenThrow(new RecipeReaderException(RecipeReaderException.Reason.BUSY, "busy"))
                .thenThrow(new IllegalStateException("broken"));

        UUID busy = start(user, "Omlet");
        awaitFinished(user, busy);
        UUID crashed = start(user, "Omlet");
        awaitFinished(user, crashed);

        mockMvc.perform(authorized(get(JOBS + "/" + busy), user))
                .andExpect(jsonPath("$.error").value("Import jest chwilowo przeciążony. Spróbuj za chwilę."));
        mockMvc.perform(authorized(get(JOBS + "/" + crashed), user))
                .andExpect(jsonPath("$.error").value("Nie udało się odczytać przepisu. Spróbuj ponownie."));
        assertThat(attempts.findAll()).extracting(RecipeImportAttempt::getStatus)
                .containsExactlyInAnyOrder(ImportAttemptStatus.PROVIDER_REJECTED, ImportAttemptStatus.FAILED);
    }

    @Test
    void showsAFinishedImportOnlyTogetherWithItsQuota() throws Exception {
        User user = saveUser();
        AtomicReference<RecipeImportStatus> visible = captureVisibleStatusWhenQuotaIsUpdated();
        when(reader.read(any(), any())).thenReturn(List.of()).thenReturn(List.of(omelette(0)));

        awaitFinished(user, start(user, "Shopping list"));
        assertThat(visible.getAndSet(null)).isEqualTo(RecipeImportStatus.READING);

        awaitFinished(user, start(user, "Omelette"));
        assertThat(visible.get()).isEqualTo(RecipeImportStatus.MATCHING);
    }

    @Test
    void showsARejectedImportOnlyTogetherWithItsQuota() throws Exception {
        AtomicReference<RecipeImportStatus> visible = captureVisibleStatusWhenQuotaIsUpdated();
        doThrow(new RejectedExecutionException()).when(worker).execute(any());

        mockMvc.perform(submit(saveUser(), "Omelette"))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("FAILED"));

        assertThat(visible.get()).isEqualTo(RecipeImportStatus.QUEUED);
        assertThat(attempts.findAll()).extracting(RecipeImportAttempt::getStatus)
                .containsExactly(ImportAttemptStatus.FAILED);
    }

    private AtomicReference<RecipeImportStatus> captureVisibleStatusWhenQuotaIsUpdated() {
        AtomicReference<RecipeImportStatus> visible = new AtomicReference<>();
        doAnswer(invocation -> {
            UUID attemptId = invocation.<RecipeImportAttempt>getArgument(0).getId();
            visible.set(CompletableFuture.supplyAsync(() -> imports.findAll().stream()
                    .filter(found -> attemptId.equals(found.getAttemptId()))
                    .findFirst().orElseThrow().getStatus()).get(5, TimeUnit.SECONDS));
            return invocation.callRealMethod();
        }).when(quota).finish(any(), any());
        return visible;
    }

    @Test
    void deletesThePhotoAndDoesNotNotifyWhenTheImportExpiredWhileReading() throws Exception {
        User user = saveUser();
        when(storage.store(anyString(), any(), anyString())).thenReturn("https://cdn.example.com/late.png");
        when(reader.read(any(), any())).thenAnswer(invocation -> {
            RecipeImport running = imports.findAll().getFirst();
            running.setStartedAt(Instant.now().minus(Duration.ofHours(1)));
            imports.save(running);
            jobs.list(user.getEmail());
            return List.of(omelette(1));
        });

        mockMvc.perform(submitPhotos(user, 1, 1024)).andExpect(status().isAccepted());

        verify(storage, timeout(5000)).delete("https://cdn.example.com/late.png", user.getId());
        verify(notifier, after(300).never()).send(any(), any());
        RecipeImport expired = imports.findAll().getFirst();
        assertThat(expired.getStatus()).isEqualTo(RecipeImportStatus.FAILED);
        assertThat(expired.getErrorKey()).isEqualTo(RecipeImportJobs.TIMED_OUT);
        assertThat(attempts.findAll()).extracting(RecipeImportAttempt::getStatus)
                .containsExactly(ImportAttemptStatus.FAILED);
    }

    @Test
    void allowsAtMostThreeImportsInProgressOrWaitingForReview() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0)));
        UUID first = start(user, "1");
        start(user, "2");
        start(user, "3");

        mockMvc.perform(submit(user, "4"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value(
                        "Masz już 3 importy w toku lub do sprawdzenia. Najpierw sprawdź albo odrzuć poprzednie."));

        awaitFinished(user, first);
        mockMvc.perform(authorized(delete(JOBS + "/" + first + "/recipes/0"), user)).andExpect(status().isNoContent());
        mockMvc.perform(submit(user, "4")).andExpect(status().isAccepted());
    }

    @Test
    void freesUploadMemoryWhenTheImportCannotStart() throws Exception {
        doThrow(new RejectedExecutionException()).when(worker).execute(any());

        for (int attempt = 0; attempt < 4; attempt++) {
            mockMvc.perform(submitPhotos(saveUser(), 2, 4 * 1024 * 1024))
                    .andExpect(status().isAccepted())
                    .andExpect(jsonPath("$.status").value("FAILED"));
        }
    }

    @Test
    void checksSizesAndLimitsBeforeWaitingForUploadMemory() throws Exception {
        User limited = saveUser();
        for (int index = 0; index < RecipeImportJobs.MAX_PENDING; index++) {
            imports.save(new RecipeImport(limited.getId(), attempts.save(new RecipeImportAttempt(limited.getId(),
                    ImportAttemptStatus.SUCCEEDED, Instant.now())).getId(), "pl", Instant.now()));
        }
        try (UploadMemory.Reservation everything = uploadMemory.reserve(
                List.of(new MockMultipartFile("files", new byte[24 * 1024 * 1024])))) {
            mockMvc.perform(submitPhotos(saveUser(), 3, 4 * 1024 * 1024)).andExpect(status().isPayloadTooLarge());
            mockMvc.perform(submitPhotos(limited, 1, 1024)).andExpect(status().isConflict());
            mockMvc.perform(submitPhotos(saveUser(), 1, 1024))
                    .andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.error").value("Serwer jest teraz zajęty. Spróbuj za chwilę."));
        }
    }

    @Test
    void runsTwoLinkImportsAtOnceWithoutHoldingUpOtherImports() throws Exception {
        CountDownLatch reading = new CountDownLatch(2);
        CountDownLatch finish = new CountDownLatch(1);
        AtomicInteger started = new AtomicInteger();
        when(webSource.read(any(), any())).thenAnswer(invocation -> {
            started.incrementAndGet();
            reading.countDown();
            finish.await();
            return new ImportSource("Omelette", List.of());
        });
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0)));
        List<User> users = List.of(saveUser(), saveUser(), saveUser());
        for (User user : users) {
            mockMvc.perform(submitLink(user, "https://example.com/recipe")).andExpect(status().isAccepted());
        }

        assertThat(reading.await(10, TimeUnit.SECONDS)).isTrue();
        User other = saveUser();
        awaitFinished(other, start(other, "Omelette"));
        assertThat(started).hasValue(2);

        finish.countDown();
        for (User user : users) {
            awaitFinished(user, imports.findAll().stream().filter(found -> found.getUserId().equals(user.getId()))
                    .findFirst().orElseThrow().getId());
        }
        assertThat(started).hasValue(3);
    }

    private MockMultipartHttpServletRequestBuilder submitPhotos(User user, int count, int size) {
        MockMultipartHttpServletRequestBuilder request = multipart(JOBS);
        for (int index = 0; index < count; index++) {
            request.file(new MockMultipartFile("files", "page.png", "image/png", Arrays.copyOf(PNG, size)));
        }
        request.header(HttpHeaders.AUTHORIZATION, "Bearer " + jwtService.generateToken(user.getId(), user.getEmail()));
        return request;
    }

    @Test
    void savesAnImportedRecipeOnceAndResolvesTheImport() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0)));
        UUID id = start(user, "Omlet");
        awaitFinished(user, id);
        String body = "{\"name\": \"Omlet\", \"portions\": 2, \"ingredients\": []}";

        mockMvc.perform(authorized(post(JOBS + "/" + id + "/recipes/0"), user)
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Omlet"));
        mockMvc.perform(authorized(post(JOBS + "/" + id + "/recipes/0"), user)
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isConflict());

        mockMvc.perform(authorized(get(JOBS), user)).andExpect(jsonPath("$.imports").isEmpty());
        assertThat(recipes.findAll()).filteredOn(recipe -> user.getId().equals(recipe.getCreatedBy())).hasSize(1);
        assertThat(imports.findById(id).orElseThrow().getResolvedAt()).isNotNull();
    }

    @Test
    void dismissesOneRecipeOfSeveralAndLetsUndoIt() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0), pancakes()));
        UUID id = start(user, "Dwa przepisy");
        awaitFinished(user, id);

        mockMvc.perform(authorized(delete(JOBS + "/" + id + "/recipes/0"), user)).andExpect(status().isNoContent());
        mockMvc.perform(authorized(get(JOBS + "/" + id), user))
                .andExpect(jsonPath("$.recipes", hasSize(1)))
                .andExpect(jsonPath("$.recipes[0].index").value(1));
        assertThat(imports.findById(id).orElseThrow().getResolvedAt()).isNull();

        mockMvc.perform(authorized(post(JOBS + "/" + id + "/recipes/0/restore"), user)).andExpect(status().isNoContent());
        mockMvc.perform(authorized(post(JOBS + "/" + id + "/recipes/0/restore"), user)).andExpect(status().isConflict());
        mockMvc.perform(authorized(get(JOBS + "/" + id), user)).andExpect(jsonPath("$.recipes", hasSize(2)));
    }

    @Test
    void hidesImportsOfOtherUsersAndRejectsWrongActions() throws Exception {
        User owner = saveUser();
        User stranger = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0)));
        UUID id = start(owner, "Omlet");
        awaitFinished(owner, id);

        mockMvc.perform(authorized(get(JOBS + "/" + id), stranger)).andExpect(status().isNotFound());
        mockMvc.perform(authorized(delete(JOBS + "/" + id + "/recipes/0"), stranger)).andExpect(status().isNotFound());
        mockMvc.perform(authorized(delete(JOBS + "/" + id + "/recipes/5"), owner)).andExpect(status().isNotFound());
        mockMvc.perform(authorized(post(JOBS + "/" + id + "/recipes/5/restore"), owner)).andExpect(status().isNotFound());
        mockMvc.perform(authorized(delete(JOBS + "/" + id), owner)).andExpect(status().isConflict());
        mockMvc.perform(authorized(post(JOBS + "/" + id + "/restore"), owner)).andExpect(status().isConflict());
    }

    @Test
    void failsImportsInterruptedByARestart() {
        User user = saveUser();
        RecipeImportAttempt attempt = attempts.save(new RecipeImportAttempt(user.getId(), ImportAttemptStatus.PENDING,
                Instant.now().minus(Duration.ofHours(2))));
        RecipeImport queued = imports.save(new RecipeImport(user.getId(), attempt.getId(), "pl",
                Instant.now().minus(Duration.ofHours(2))));
        RecipeImportAttempt orphan = attempts.save(new RecipeImportAttempt(user.getId(), ImportAttemptStatus.PENDING,
                Instant.now().minus(Duration.ofHours(2))));

        jobs.recoverInterrupted();

        assertThat(attempts.findById(orphan.getId()).orElseThrow().getStatus()).isEqualTo(ImportAttemptStatus.FAILED);

        RecipeImport recovered = imports.findById(queued.getId()).orElseThrow();
        assertThat(recovered.getStatus()).isEqualTo(RecipeImportStatus.FAILED);
        assertThat(recovered.getErrorKey()).isEqualTo(RecipeImportJobs.INTERRUPTED);
        assertThat(attempts.findById(attempt.getId()).orElseThrow().getStatus()).isEqualTo(ImportAttemptStatus.FAILED);
    }

    @Test
    void failsImportsRunningLongerThanTheTimeBudget() throws Exception {
        User user = saveUser();
        RecipeImport stuck = new RecipeImport(user.getId(), null, "pl", Instant.now().minus(Duration.ofMinutes(2)));
        stuck.setStatus(RecipeImportStatus.MATCHING);
        stuck.setStartedAt(Instant.now().minus(Duration.ofMinutes(1)));
        imports.save(stuck);

        mockMvc.perform(authorized(get(JOBS), user))
                .andExpect(jsonPath("$.imports[0].status").value("FAILED"))
                .andExpect(jsonPath("$.imports[0].error").value("Import trwał za długo. Spróbuj ponownie."));
    }

    @Test
    void cleansUpOldAndResolvedImportsWithTheirUnsavedPhotos() throws Exception {
        User user = saveUser();
        ready(user, Instant.now().minus(Duration.ofDays(8)), ImportItemState.PENDING,
                "https://cdn.example.com/old.png");
        RecipeImport saved = ready(user, Instant.now().minus(Duration.ofDays(1)), ImportItemState.SAVED,
                "https://cdn.example.com/saved.png");
        saved.setResolvedAt(Instant.now().minus(Duration.ofHours(2)));
        imports.save(saved);
        RecipeImport dismissedRecently = ready(user, Instant.now().minus(Duration.ofDays(1)),
                ImportItemState.DISMISSED, "https://cdn.example.com/recent.png");
        dismissedRecently.setResolvedAt(Instant.now());
        imports.save(dismissedRecently);
        doThrow(new IllegalStateException("storage down")).when(storage).delete(eq("https://cdn.example.com/old.png"), any());

        jobs.cleanUp();

        assertThat(imports.findAll()).extracting(RecipeImport::getId).containsExactly(dismissedRecently.getId());
        verify(storage).delete("https://cdn.example.com/old.png", user.getId());
        verify(storage, never()).delete(eq("https://cdn.example.com/saved.png"), any());
    }

    @Test
    void deletesImportAttemptsOlderThanThirtyDays() {
        User user = saveUser();
        attempts.save(new RecipeImportAttempt(user.getId(), ImportAttemptStatus.SUCCEEDED,
                Instant.now().minus(Duration.ofDays(31))));
        RecipeImportAttempt recent = attempts.save(new RecipeImportAttempt(user.getId(),
                ImportAttemptStatus.FAILED, Instant.now().minus(Duration.ofDays(29))));

        quota.deleteOldAttempts();

        assertThat(attempts.findAll()).extracting(RecipeImportAttempt::getId).containsExactly(recent.getId());
    }

    @Test
    void keepsThePhotoOfARecipeSavedWhileCleanupRuns() throws Exception {
        User user = saveUser();
        RecipeImport expired = ready(user, Instant.now().minus(Duration.ofDays(8)), ImportItemState.PENDING,
                "https://cdn.example.com/raced.png");
        List<RecipeImport> found = List.of(imports.findById(expired.getId()).orElseThrow());
        doAnswer(invocation -> {
            RecipeImport saved = imports.findById(expired.getId()).orElseThrow();
            ImportedRecipe recipe = new ImportedRecipe("Omlet", 1, 0, null, null, null, null, List.of(), List.of(),
                    "https://cdn.example.com/raced.png", null);
            saved.setItems(JSON.writeValueAsString(List.of(new ImportItem(recipe, ImportItemState.SAVED))));
            imports.save(saved);
            return found;
        }).when(imports).findFinishedWith(any(), any());

        jobs.cleanUp();

        verify(storage, never()).delete(eq("https://cdn.example.com/raced.png"), any());
        assertThat(imports.findById(expired.getId())).isEmpty();
    }

    @Test
    void skipsImportsThatAreNoLongerFinishedWhenCleanupReachesThem() throws Exception {
        User user = saveUser();
        RecipeImport dismissed = ready(user, Instant.now().minus(Duration.ofDays(1)), ImportItemState.DISMISSED,
                "https://cdn.example.com/restored.png");
        dismissed.setResolvedAt(Instant.now().minus(Duration.ofHours(2)));
        imports.save(dismissed);
        List<RecipeImport> found = List.of(imports.findById(dismissed.getId()).orElseThrow());
        doAnswer(invocation -> {
            RecipeImport restored = imports.findById(dismissed.getId()).orElseThrow();
            restored.setResolvedAt(null);
            imports.save(restored);
            return found;
        }).when(imports).findFinishedWith(any(), any());

        jobs.cleanUp();

        verify(storage, never()).delete(eq("https://cdn.example.com/restored.png"), any());
        assertThat(imports.findById(dismissed.getId())).isPresent();
    }

    @Test
    void keepsTheDishPhotoForASingleImportedRecipe() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(1)));
        when(storage.store(anyString(), any(), anyString())).thenReturn("https://cdn.example.com/dish.png");

        mockMvc.perform(multipart(JOBS).file(new MockMultipartFile("files", "dish.png", "image/png", PNG))
                        .header(HttpHeaders.AUTHORIZATION, bearer(user)))
                .andExpect(status().isAccepted());
        UUID id = imports.findAll().getFirst().getId();
        awaitFinished(user, id);

        mockMvc.perform(authorized(get(JOBS + "/" + id), user))
                .andExpect(jsonPath("$.recipes[0].recipe.image_url").value("https://cdn.example.com/dish.png"));
    }

    @Test
    void importsARecipeFromAWebLinkWithItsSourceAndPhoto() throws Exception {
        User user = saveUser();
        String link = "https://www.kwestiasmaku.com/przepis/omlet";
        URI photo = URI.create("https://cdn.example.com/omlet.png");
        when(webSource.read(eq(URI.create(link)), any()))
                .thenReturn(new ImportSource("Name: Omlet", List.of(), link, photo));
        when(webSource.photo(eq(photo), any()))
                .thenReturn(Optional.of(new ImportSource.Image(PNG, RecipeImageType.PNG)));
        when(storage.store(anyString(), any(), eq("image/png"))).thenReturn("https://cdn.example.com/stored.png");
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0)));

        MvcResult result = mockMvc.perform(submitLink(user, " " + link + " "))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.source_label").value("kwestiasmaku.com"))
                .andReturn();
        UUID id = UUID.fromString(JSON.readTree(result.getResponse().getContentAsString()).path("id").asString());
        awaitFinished(user, id);

        mockMvc.perform(authorized(get(JOBS + "/" + id), user))
                .andExpect(jsonPath("$.status").value("READY"))
                .andExpect(jsonPath("$.source_label").value("kwestiasmaku.com"))
                .andExpect(jsonPath("$.recipes[0].recipe.source_url").value(link))
                .andExpect(jsonPath("$.recipes[0].recipe.image_url").value("https://cdn.example.com/stored.png"));
        verify(reader).read(argThat(source -> "Name: Omlet".equals(source.text())), any());
        assertThat(attempts.findAll()).extracting(RecipeImportAttempt::getStatus)
                .containsExactly(ImportAttemptStatus.SUCCEEDED);
    }

    @Test
    void keepsTheRecipeWhenItsPhotoCannotBeDownloaded() throws Exception {
        User user = saveUser();
        String link = "https://aniagotuje.pl/przepis/omlet";
        URI photo = URI.create("https://cdn.example.com/omlet.png");
        when(webSource.read(any(), any())).thenReturn(new ImportSource("Name: Omlet", List.of(), link, photo));
        when(webSource.photo(any(), any())).thenThrow(new IllegalStateException("broken"));
        when(reader.read(any(), any())).thenReturn(List.of(omelette(0)));

        MvcResult result = mockMvc.perform(submitLink(user, link)).andExpect(status().isAccepted()).andReturn();
        UUID id = UUID.fromString(JSON.readTree(result.getResponse().getContentAsString()).path("id").asString());
        awaitFinished(user, id);

        mockMvc.perform(authorized(get(JOBS + "/" + id), user))
                .andExpect(jsonPath("$.status").value("READY"))
                .andExpect(jsonPath("$.recipes[0].recipe.source_url").value(link))
                .andExpect(jsonPath("$.recipes[0].recipe.image_url").doesNotExist());
        verify(storage, never()).store(anyString(), any(), anyString());
    }

    @Test
    void doesNotUseTheDailyLimitWhenThePageCannotBeRead() throws Exception {
        User user = saveUser();
        when(webSource.read(any(), any())).thenThrow(new ImportSourceException(PageFetcher.PAGE_BLOCKED));

        MvcResult result = mockMvc.perform(submitLink(user, "https://blocked.example.com/przepis"))
                .andExpect(status().isAccepted()).andReturn();
        UUID id = UUID.fromString(JSON.readTree(result.getResponse().getContentAsString()).path("id").asString());
        awaitFinished(user, id);

        mockMvc.perform(authorized(get(JOBS), user))
                .andExpect(jsonPath("$.imports[0].status").value("FAILED"))
                .andExpect(jsonPath("$.imports[0].source_label").value("blocked.example.com"))
                .andExpect(jsonPath("$.imports[0].error")
                        .value("Ta strona nie pozwala pobrać przepisu. Zrób zrzut ekranu albo wklej tekst."))
                .andExpect(jsonPath("$.quota.remaining").value(5));
        verify(reader, never()).read(any(), any());
        assertThat(attempts.findAll()).extracting(RecipeImportAttempt::getStatus)
                .containsExactly(ImportAttemptStatus.SOURCE_FAILED);
    }

    @Test
    void asksForAScreenshotWithoutUsingTheLimitWhenTheVideoDescriptionHasNoRecipe() throws Exception {
        User user = saveUser();
        when(webSource.read(any(), any())).thenReturn(new ImportSource("Title: Omelette", List.of(),
                "https://www.youtube.com/watch?v=abcdefghijk", null, false, VideoDescription.NO_RECIPE_IN_VIDEO));
        when(reader.read(any(), any())).thenReturn(List.of());

        MvcResult result = mockMvc.perform(submitLink(user, "https://youtu.be/abcdefghijk"))
                .andExpect(status().isAccepted()).andReturn();
        UUID id = UUID.fromString(JSON.readTree(result.getResponse().getContentAsString()).path("id").asString());
        awaitFinished(user, id);

        mockMvc.perform(authorized(get(JOBS), user))
                .andExpect(jsonPath("$.imports[0].status").value("FAILED"))
                .andExpect(jsonPath("$.imports[0].error").value(
                        "Ten film nie ma przepisu w opisie. Zrób screenshot i udostępnij go do Mealories."))
                .andExpect(jsonPath("$.quota.remaining").value(5));
    }

    @Test
    void rejectsLinksThatCannotBeImportedBeforeUsingTheLimit() throws Exception {
        User user = saveUser();

        mockMvc.perform(submitLink(user, "https://www.instagram.com/reel/abc/"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value(
                        "Nie da się pobrać przepisu z tego linku. Zrób screenshot i udostępnij go do Mealories."));
        mockMvc.perform(submitLink(user, "przepis na omlet"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("To nie wygląda na link do strony."));
        mockMvc.perform(submitLink(user, "https://example.com:8080/omlet"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Ten adres nie jest obsługiwany."));
        mockMvc.perform(submitLink(user, "https://example.com/omlet").param("text", "Omlet"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Wybierz jedno źródło: zdjęcia, tekst albo link."));
        mockMvc.perform(submitLink(user, "https://example.com/omlet")
                        .file(new MockMultipartFile("files", "a.png", "image/png", PNG)))
                .andExpect(status().isBadRequest());

        assertThat(imports.findAll()).isEmpty();
        assertThat(attempts.findAll()).isEmpty();
        verify(webSource, never()).read(any(), any());
    }

    @Test
    void importsARecipeFromAnUploadedPdfWithoutTakingAPageAsThePhoto() throws Exception {
        User user = saveUser();
        when(reader.read(any(), any())).thenReturn(List.of(omelette(1)));
        byte[] pdf = TestPdfs.withText(List.of("Omelette\n" + "Whisk three eggs with salt and fry them on butter. ".repeat(6)));

        MvcResult result = mockMvc.perform(submitPdf(user, "C:\\fakepath\\omlet.pdf", pdf))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.source_label").value("omlet.pdf"))
                .andReturn();
        UUID id = UUID.fromString(JSON.readTree(result.getResponse().getContentAsString()).path("id").asString());
        awaitFinished(user, id);

        mockMvc.perform(authorized(get(JOBS + "/" + id), user))
                .andExpect(jsonPath("$.status").value("READY"))
                .andExpect(jsonPath("$.recipes[0].recipe.image_url").doesNotExist())
                .andExpect(jsonPath("$.recipes[0].recipe.source_url").doesNotExist());
        verify(reader).read(argThat(source -> source.text().startsWith("Omelette") && source.documentPages()), any());
        verify(storage, never()).store(anyString(), any(), anyString());
    }

    @Test
    void reportsPdfFilesThatCannotBeReadWithoutUsingTheLimit() throws Exception {
        User user = saveUser();

        MvcResult result = mockMvc.perform(submitPdf(user, "broken.pdf", "%PDF-1.7 broken".getBytes()))
                .andExpect(status().isAccepted()).andReturn();
        UUID id = UUID.fromString(JSON.readTree(result.getResponse().getContentAsString()).path("id").asString());
        awaitFinished(user, id);

        mockMvc.perform(authorized(get(JOBS), user))
                .andExpect(jsonPath("$.imports[0].status").value("FAILED"))
                .andExpect(jsonPath("$.imports[0].error").value("Nie udało się odczytać pliku PDF."))
                .andExpect(jsonPath("$.quota.remaining").value(5));
        assertThat(attempts.findAll()).extracting(RecipeImportAttempt::getStatus)
                .containsExactly(ImportAttemptStatus.SOURCE_FAILED);
        verify(reader, never()).read(any(), any());
    }

    @Test
    void rejectsPdfFilesThatAreTooLargeOrMixedWithOtherSources() throws Exception {
        User user = saveUser();
        byte[] large = new byte[(int) PdfRecipeSource.MAX_PDF_BYTES + 1];
        System.arraycopy("%PDF-".getBytes(), 0, large, 0, 5);
        byte[] pdf = TestPdfs.withText(List.of("Omelette"));

        mockMvc.perform(submitPdf(user, "large.pdf", large))
                .andExpect(status().isPayloadTooLarge())
                .andExpect(jsonPath("$.error").value("Plik PDF jest za duży. Maksymalny rozmiar to 10 MB."));
        mockMvc.perform(submitPdf(user, "omlet.pdf", pdf).param("text", "Omlet"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Wybierz jedno źródło: zdjęcia, tekst albo link."));
        mockMvc.perform(submitPdf(user, "omlet.pdf", pdf).file(new MockMultipartFile("files", "a.png", "image/png", PNG)))
                .andExpect(status().isBadRequest());
        mockMvc.perform(submitPdf(user, "omlet.pdf", pdf).param("url", "https://example.com/omlet"))
                .andExpect(status().isBadRequest());

        assertThat(imports.findAll()).isEmpty();
        assertThat(attempts.findAll()).isEmpty();
    }

    @Test
    void labelsUploadedFilesWithTheirNameOnly() {
        assertThat(RecipeImportJobs.fileLabel(null)).isNull();
        assertThat(RecipeImportJobs.fileLabel("  ")).isNull();
        assertThat(RecipeImportJobs.fileLabel("recipes/zupa.pdf")).isEqualTo("zupa.pdf");
        assertThat(RecipeImportJobs.fileLabel("a".repeat(300) + ".pdf")).hasSize(RecipeImportJobs.MAX_LABEL_LENGTH);
    }

    @Test
    void rejectsImportsWithoutSource() throws Exception {
        User user = saveUser();

        mockMvc.perform(submit(user, " ")).andExpect(status().isBadRequest());

        assertThat(imports.findAll()).isEmpty();
    }

    private RecipeImport ready(User user, Instant createdAt, ImportItemState state, String photo) {
        RecipeImport recipeImport = new RecipeImport(user.getId(), null, "pl", createdAt);
        recipeImport.setStatus(RecipeImportStatus.READY);
        ImportedRecipe recipe = new ImportedRecipe("Omlet", 1, 0, null, null, null, null, List.of(), List.of(), photo, null);
        recipeImport.setItems(JSON.writeValueAsString(List.of(new ImportItem(recipe, state))));
        return imports.save(recipeImport);
    }

    private UUID start(User user, String text) throws Exception {
        MvcResult result = mockMvc.perform(submit(user, text)).andExpect(status().isAccepted()).andReturn();
        return UUID.fromString(JSON.readTree(result.getResponse().getContentAsString()).path("id").asString());
    }

    private void awaitFinished(User user, UUID id) throws Exception {
        long until = System.nanoTime() + Duration.ofSeconds(10).toNanos();
        while (System.nanoTime() < until) {
            MvcResult result = mockMvc.perform(authorized(get(JOBS + "/" + id), user)).andReturn();
            JsonNode body = JSON.readTree(result.getResponse().getContentAsString());
            String status = body.path("status").asString();
            if ("READY".equals(status) || "FAILED".equals(status)) {
                return;
            }
            Thread.sleep(20);
        }
        throw new AssertionError("Import " + id + " did not finish");
    }

    private MockMultipartHttpServletRequestBuilder submit(User user, String text) {
        MockMultipartHttpServletRequestBuilder request = multipart(JOBS);
        request.param("text", text).header(HttpHeaders.AUTHORIZATION, bearer(user));
        return request;
    }

    private MockMultipartHttpServletRequestBuilder submitPdf(User user, String name, byte[] pdf) {
        MockMultipartHttpServletRequestBuilder request = multipart(JOBS);
        request.file(new MockMultipartFile("files", name, "application/pdf", pdf))
                .header(HttpHeaders.AUTHORIZATION, bearer(user));
        return request;
    }

    private MockMultipartHttpServletRequestBuilder submitLink(User user, String link) {
        MockMultipartHttpServletRequestBuilder request = multipart(JOBS);
        request.param("url", link).header(HttpHeaders.AUTHORIZATION, bearer(user));
        return request;
    }

    private MockHttpServletRequestBuilder authorized(MockHttpServletRequestBuilder request, User user) {
        return request.header(HttpHeaders.AUTHORIZATION, bearer(user));
    }

    private User saveUser() {
        User user = new User();
        user.setEmail("background-" + UUID.randomUUID() + "@example.com");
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
                new ExtractedIngredient("Sól", "sól", 1, "pinch", 1.0, "Do podania")),
                List.of(new RecipeStep(null, "Roztrzep jajka.")), dishPhoto);
    }

    private static ExtractedRecipe pancakes() {
        return new ExtractedRecipe("Naleśniki", 4, 30, null, null, null, null, List.of(
                new ExtractedIngredient("Mąka", "mąka", 250, "g", 250.0)),
                List.of(new RecipeStep(null, "Wymieszaj.")), 0);
    }
}
