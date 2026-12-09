package com.mealories.server.handler;

import com.mealories.server.TestcontainersConfiguration;
import com.mealories.server.auth.ClerkTokens;
import com.mealories.server.config.LocaleConfig;
import com.mealories.server.user.User;
import com.mealories.server.user.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.util.Locale;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class ErrorResponsesIntegrationTest {

    private static final Locale POLISH = LocaleConfig.DEFAULT_LOCALE;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private MessageSource messageSource;

    @Autowired
    private UserRepository userRepository;

    private String message(String key, Locale locale) {
        return messageSource.getMessage(key, null, locale);
    }

    private String savedUserToken() {
        User user = new User();
        user.setEmail("user-" + UUID.randomUUID() + "@example.com");
        userRepository.save(user);
        return ClerkTokens.forUser(user);
    }

    private ResultActions updateProfile(String token, String language, String body) throws Exception {
        return mockMvc.perform(put("/api/profile")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .header(HttpHeaders.ACCEPT_LANGUAGE, language)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    @Test
    void invalidProfileReturnsPolishMessageByDefault() throws Exception {
        mockMvc.perform(put("/api/profile")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + savedUserToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"target_kcal\":-1}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value(message("validation.nutrition.negative", POLISH)));
    }

    @Test
    void invalidProfileReturnsEnglishMessageWhenRequested() throws Exception {
        updateProfile(savedUserToken(), "en", "{\"target_kcal\":-1}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Calories and macros cannot be negative."));
    }

    @Test
    void profileWithMalformedJsonReturnsBadRequest() throws Exception {
        updateProfile(savedUserToken(), "pl", "{\"display_name\":")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value(message(GlobalExceptionHandler.BAD_REQUEST, POLISH)));
    }

    @ParameterizedTest
    @CsvSource({
            "GET, /api/meals, ",
            "GET, /api/meals/day/2026-10-14, ",
            "POST, /api/meals, {}",
            "POST, /api/recipes, {}",
            "GET, /api/shopping-list, ",
            "PUT, /api/profile, {}"
    })
    void tokenOfMissingUserReturnsUnauthorized(String method, String path, String body) throws Exception {
        String token = ClerkTokens.token("user_missing_" + UUID.randomUUID())
                .email("missing-" + UUID.randomUUID() + "@example.com", false)
                .build();

        mockMvc.perform(request(HttpMethod.valueOf(method), path)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body == null ? "" : body))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value(message(GlobalExceptionHandler.UNAUTHORIZED, POLISH)));
    }

    @ParameterizedTest
    @CsvSource({
            "GET, /api/auth/me, ",
            "GET, /api/meals, ",
            "GET, /api/meals/day/2026-10-14, ",
            "POST, /api/meals, {}",
            "POST, /api/recipes, {}",
            "GET, /api/shopping-list, ",
            "GET, /api/shopping-list/recipes, ",
            "POST, /api/shopping-list, {}",
            "POST, /api/shopping-list/recipes, {}",
            "DELETE, /api/shopping-list/clear, ",
            "GET, /api/profile, ",
            "PUT, /api/profile, {}"
    })
    void requestWithoutTokenReturnsTranslatedUnauthorized(String method, String path, String body) throws Exception {
        mockMvc.perform(request(HttpMethod.valueOf(method), path)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "en")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body == null ? "" : body))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Authentication required."));
    }

    @Test
    void profileUpdateOfExistingUserSucceeds() throws Exception {
        updateProfile(savedUserToken(), "pl", "{\"display_name\":\"Alice\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.display_name").value("Alice"));
    }

    @Test
    void wrongPathVariableTypeReturnsBadRequest() throws Exception {
        mockMvc.perform(get("/api/recipes/not-a-uuid").header(HttpHeaders.ACCEPT_LANGUAGE, "en"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Malformed request."));
    }
}
