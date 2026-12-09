package com.mealories.server.user;

import com.mealories.server.TestcontainersConfiguration;
import com.mealories.server.auth.ClerkTokens;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class HealthConsentIntegrationTest {

    private static final String HEALTH_DATA = """
            {"gender":"female","age":30,"weight":70.5,"height":168,"target_weight":65,"lifestyle_activity":1.2,
             "exercise_activity":0.2,"activity":"medium","goal":"reduce","change_speed":0.5,"target_kcal":1900,
             "target_protein":120,"is_manual_macros":true}
            """;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private UserProfileRepository profileRepository;

    @Autowired
    private ProfileService profileService;

    @Autowired
    private TransactionTemplate transactions;

    private User user;
    private String token;

    @BeforeEach
    void saveUser() {
        user = new User();
        user.setEmail("consent-" + UUID.randomUUID() + "@example.com");
        userRepository.save(user);
        token = ClerkTokens.forUser(user);
    }

    private ResultActions send(MockHttpServletRequestBuilder request) throws Exception {
        return mockMvc.perform(request
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "en")
                .contentType(MediaType.APPLICATION_JSON));
    }

    private ResultActions saveProfile(String body) throws Exception {
        return send(put("/api/profile").content(body));
    }

    @Test
    void rejectsHealthDataWithoutConsent() throws Exception {
        for (String field : new String[] {"\"gender\":\"male\"", "\"age\":30", "\"weight\":70", "\"height\":180",
                "\"target_weight\":65", "\"lifestyle_activity\":1.2", "\"exercise_activity\":0.1",
                "\"activity\":\"low\"", "\"goal\":\"reduce\"", "\"change_speed\":0.5"}) {
            saveProfile("{" + field + "}")
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error").value("Tick the consent to processing health data to save this data."));
        }
        send(get("/api/profile"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.age").value(nullValue()))
                .andExpect(jsonPath("$.health_consent_at").value(nullValue()));
    }

    @Test
    void savesOtherProfileDataWithoutConsent() throws Exception {
        saveProfile("{\"display_name\":\"Alice\",\"target_kcal\":2000}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.display_name").value("Alice"))
                .andExpect(jsonPath("$.target_kcal").value(2000));
    }

    @Test
    void savesHealthDataAfterConsent() throws Exception {
        send(post("/api/profile/health-consent"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.health_consent_at").isNotEmpty())
                .andExpect(jsonPath("$.health_consent_version").value(ProfileService.HEALTH_CONSENT_VERSION));

        saveProfile(HEALTH_DATA)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.age").value(30))
                .andExpect(jsonPath("$.weight").value(70.5))
                .andExpect(jsonPath("$.health_consent_at").isNotEmpty());
    }

    @Test
    void withdrawingConsentRemovesHealthDataAndTargetsButKeepsTheName() throws Exception {
        send(post("/api/profile/health-consent")).andExpect(status().isOk());
        saveProfile(HEALTH_DATA.replace("{", "{\"display_name\":\"Alice\",")).andExpect(status().isOk());

        send(delete("/api/profile/health-consent"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.display_name").value("Alice"))
                .andExpect(jsonPath("$.health_consent_at").value(nullValue()))
                .andExpect(jsonPath("$.health_consent_version").value(nullValue()))
                .andExpect(jsonPath("$.gender").value(nullValue()))
                .andExpect(jsonPath("$.age").value(nullValue()))
                .andExpect(jsonPath("$.weight").value(nullValue()))
                .andExpect(jsonPath("$.height").value(nullValue()))
                .andExpect(jsonPath("$.target_weight").value(nullValue()))
                .andExpect(jsonPath("$.lifestyle_activity").value(nullValue()))
                .andExpect(jsonPath("$.exercise_activity").value(nullValue()))
                .andExpect(jsonPath("$.activity").value(nullValue()))
                .andExpect(jsonPath("$.goal").value(nullValue()))
                .andExpect(jsonPath("$.change_speed").value(nullValue()))
                .andExpect(jsonPath("$.target_kcal").value(nullValue()))
                .andExpect(jsonPath("$.target_protein").value(nullValue()))
                .andExpect(jsonPath("$.is_manual_macros").value(false));

        saveProfile("{\"age\":31}").andExpect(status().isConflict());
    }

    @Test
    void withdrawingConsentWorksBeforeTheProfileExists() throws Exception {
        send(delete("/api/profile/health-consent"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.health_consent_at").value(nullValue()));
    }

    @Test
    void withdrawalWaitsForAProfileSaveThatIsStillRunning() throws Exception {
        send(post("/api/profile/health-consent")).andExpect(status().isOk());
        CompletableFuture<UserProfile> withdrawal = new CompletableFuture<>();

        transactions.executeWithoutResult(status -> {
            UserProfile locked = profileRepository.findLockedById(user.getId()).orElseThrow();
            withdrawal.completeAsync(() -> profileService.withdrawHealthConsent(user.getEmail()));
            assertThat(withdrawal).failsWithin(300, TimeUnit.MILLISECONDS);
            locked.setAge(40);
            profileRepository.save(locked);
        });

        assertThat(withdrawal.get(10, TimeUnit.SECONDS).getAge()).isNull();
        assertThat(profileRepository.findById(user.getId()).orElseThrow().getAge()).isNull();
    }
}
