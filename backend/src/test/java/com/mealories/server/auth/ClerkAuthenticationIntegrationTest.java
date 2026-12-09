package com.mealories.server.auth;

import com.mealories.server.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "auth.password-sign-in=true")
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class ClerkAuthenticationIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @DynamicPropertySource
    static void clerkProperties(DynamicPropertyRegistry registry) {
        registry.add("clerk.issuer", () -> ClerkTokens.ISSUER);
        registry.add("clerk.jwt-key", ClerkTokens::publicKeyPem);
    }

    private static String clerkUserId() {
        return "user_" + UUID.randomUUID();
    }

    private static String uniqueEmail() {
        return "clerk-" + UUID.randomUUID() + "@example.com";
    }

    private final ObjectMapper objectMapper = new ObjectMapper();

    private String registerWithPassword(String email) throws Exception {
        String body = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"name\":\"Alice\",\"password\":\"secret123\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).get("user_id").asString();
    }

    private String userId(ResultActions result) throws Exception {
        return objectMapper.readTree(result.andReturn().getResponse().getContentAsString()).get("user_id").asString();
    }

    private ResultActions me(String token) throws Exception {
        return mockMvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
    }

    @Test
    void firstRequestWithVerifiedEmailCreatesAnAccount() throws Exception {
        String email = uniqueEmail();

        me(ClerkTokens.token(clerkUserId()).email(email, true).build())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(email))
                .andExpect(jsonPath("$.role").value("USER"))
                .andExpect(jsonPath("$.user_id").isNotEmpty());
    }

    @Test
    void verifiedEmailLinksAnExistingAccountRegardlessOfLetterCase() throws Exception {
        String email = "Clerk-" + UUID.randomUUID() + "@Example.com";
        String existingUserId = registerWithPassword(email);

        me(ClerkTokens.token(clerkUserId()).email(email.toLowerCase(), true).build())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user_id").value(existingUserId))
                .andExpect(jsonPath("$.email").value(email))
                .andExpect(jsonPath("$.name").value("Alice"));
    }

    @Test
    void linkedAccountIsFoundByClerkIdAfterTheEmailChanges() throws Exception {
        String clerkUserId = clerkUserId();
        String first = userId(me(ClerkTokens.token(clerkUserId).email(uniqueEmail(), true).build()).andExpect(status().isOk()));

        String second = userId(me(ClerkTokens.token(clerkUserId).email(uniqueEmail(), false).build()).andExpect(status().isOk()));

        assertThat(second).isEqualTo(first);
    }

    @Test
    void unverifiedEmailDoesNotCreateOrLinkAnAccount() throws Exception {
        String email = uniqueEmail();
        registerWithPassword(email);

        me(ClerkTokens.token(clerkUserId()).email(email, false).build()).andExpect(status().isUnauthorized());
        me(ClerkTokens.token(clerkUserId()).email(uniqueEmail(), false).build()).andExpect(status().isUnauthorized());
    }

    @Test
    void accountLinkedToAnotherClerkUserIsNotTakenOver() throws Exception {
        String email = uniqueEmail();
        me(ClerkTokens.token(clerkUserId()).email(email, true).build()).andExpect(status().isOk());

        me(ClerkTokens.token(clerkUserId()).email(email, true).build()).andExpect(status().isUnauthorized());
    }

    @Test
    void tokenWithoutEmailIsRejectedForAnUnknownClerkUser() throws Exception {
        me(ClerkTokens.token(clerkUserId()).build()).andExpect(status().isUnauthorized());
    }

    @Test
    void tokenFromAnotherIssuerIsRejected() throws Exception {
        me(ClerkTokens.token(clerkUserId()).email(uniqueEmail(), true).issuer("https://clerk.other.test").build())
                .andExpect(status().isUnauthorized());
    }

    @Test
    void tokenSignedWithAnUnknownKeyIsRejected() throws Exception {
        me(ClerkTokens.token(clerkUserId()).email(uniqueEmail(), true).signedWithUnknownKey().build())
                .andExpect(status().isUnauthorized());
    }

    @Test
    void expiredTokenIsRejected() throws Exception {
        me(ClerkTokens.token(clerkUserId()).email(uniqueEmail(), true).expiredAt(Instant.now().minusSeconds(300)).build())
                .andExpect(status().isUnauthorized());
    }

    @Test
    void tokenIssuedForAnotherSiteIsRejected() throws Exception {
        me(ClerkTokens.token(clerkUserId()).email(uniqueEmail(), true).claim("azp", "https://evil.example").build())
                .andExpect(status().isUnauthorized());
    }

    @Test
    void tokenOfAPendingSessionIsRejected() throws Exception {
        me(ClerkTokens.token(clerkUserId()).email(uniqueEmail(), true).claim("sts", "pending").build())
                .andExpect(status().isUnauthorized());
    }

    @Test
    void linkingAnAccountTurnsOffItsPasswordAndOldTokens() throws Exception {
        String email = uniqueEmail();
        String registered = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"name\":\"Alice\",\"password\":\"secret123\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String legacyToken = objectMapper.readTree(registered).get("token").asString();

        me(ClerkTokens.token(clerkUserId()).email(email, true).build()).andExpect(status().isOk());

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"secret123\"}"))
                .andExpect(status().isUnauthorized());
        me(legacyToken).andExpect(status().isUnauthorized());
    }

    @Test
    void clerkTokenCannotBeExchangedForALegacyToken() throws Exception {
        String clerkToken = ClerkTokens.token(clerkUserId()).email(uniqueEmail(), true).build();

        mockMvc.perform(post("/api/auth/refresh").header(HttpHeaders.AUTHORIZATION, "Bearer " + clerkToken))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void accountCreatedThroughClerkCannotSignInWithAPassword() throws Exception {
        String email = uniqueEmail();
        me(ClerkTokens.token(clerkUserId()).email(email, true).build()).andExpect(status().isOk());

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"anything123\"}"))
                .andExpect(status().isUnauthorized());
    }
}
