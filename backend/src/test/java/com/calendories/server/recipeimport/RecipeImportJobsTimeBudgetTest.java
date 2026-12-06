package com.calendories.server.recipeimport;

import com.calendories.server.TestcontainersConfiguration;
import com.calendories.server.auth.JwtService;
import com.calendories.server.off.OffLookupService;
import com.calendories.server.recipe.RecipeImageStorage;
import com.calendories.server.recipe.RecipeStep;
import com.calendories.server.user.User;
import com.calendories.server.user.UserRepository;
import com.calendories.server.user.UserRole;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {"recipe-import.app-daily-limit=100000", "recipe-import.time-budget=200ms"})
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class RecipeImportJobsTimeBudgetTest {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n', 0, 0};

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private RecipeImportRepository imports;

    @Autowired
    private RecipeImportAttemptRepository attempts;

    @MockitoBean
    private RecipeReader reader;

    @MockitoBean
    private RecipeImageStorage storage;

    @MockitoBean
    private IngredientMatcher matcher;

    @MockitoBean
    private OpenRouterChat chat;

    @MockitoBean
    private OffLookupService offLookupService;

    @AfterEach
    void clear() {
        imports.deleteAll();
        attempts.deleteAll();
    }

    @Test
    void failsAnImportThatTakesTooLongAndDeletesItsPhoto() throws Exception {
        User user = new User();
        user.setEmail("slow-" + UUID.randomUUID() + "@example.com");
        user.setPasswordHash("hash");
        user.setRole(UserRole.USER);
        userRepository.save(user);
        when(reader.read(any(), any())).thenAnswer(invocation -> {
            Thread.sleep(Duration.ofMillis(400));
            return List.of(new ExtractedRecipe("Omlet", 1, 0, null, null, null, null,
                    List.of(new ExtractedIngredient("Jajka", "jajko", 2, "piece", 100.0)),
                    List.of(new RecipeStep(null, "Usmaż.")), 1));
        });
        when(matcher.match(any(), anyString(), any(), any())).thenReturn(List.of(
                new ImportedIngredient("Jajka", 2, "piece", null, false, "jajko", List.of())));
        when(storage.store(anyString(), any(), anyString())).thenReturn("https://cdn.example.com/slow.png");

        mockMvc.perform(multipart("/api/recipe-imports/jobs")
                        .file(new MockMultipartFile("files", "dish.png", "image/png", PNG))
                        .header(HttpHeaders.AUTHORIZATION,
                                "Bearer " + jwtService.generateToken(user.getId(), user.getEmail())))
                .andExpect(status().isAccepted());

        verify(storage, timeout(5000)).delete("https://cdn.example.com/slow.png", user.getId());
        RecipeImport failed = awaitFinished();
        assertThat(failed.getStatus()).isEqualTo(RecipeImportStatus.FAILED);
        assertThat(failed.getErrorKey()).isEqualTo(RecipeImportJobs.TIMED_OUT);
    }

    private RecipeImport awaitFinished() throws InterruptedException {
        long until = System.nanoTime() + Duration.ofSeconds(5).toNanos();
        while (System.nanoTime() < until) {
            RecipeImport recipeImport = imports.findAll().getFirst();
            if (!recipeImport.getStatus().inProgress()) {
                return recipeImport;
            }
            Thread.sleep(20);
        }
        throw new AssertionError("Import did not finish");
    }
}
