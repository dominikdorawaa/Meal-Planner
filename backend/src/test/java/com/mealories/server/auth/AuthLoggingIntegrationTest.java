package com.mealories.server.auth;

import com.mealories.server.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.ObjectMapper;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "auth.password-sign-in=true")
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class AuthLoggingIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    private final String email = "logging-" + UUID.randomUUID() + "@example.com";

    private ResultActions send(String path, String address, String password) throws Exception {
        return mockMvc.perform(post(path)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + address + "\",\"name\":\"Alice\",\"password\":\"" + password + "\"}"));
    }

    @Test
    void signingInAndSavingAProfileLeavesNoEmailOrSqlInTheLogs(CapturedOutput output) throws Exception {
        send("/api/auth/register", email, "secret123").andExpect(status().isOk());
        String body = send("/api/auth/login", email, "secret123")
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String token = objectMapper.readTree(body).get("token").asString();

        mockMvc.perform(put("/api/profile")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"display_name\":\"Alice\"}"))
                .andExpect(status().isOk());

        assertThat(output.getAll()).doesNotContain(email, "DEBUG:", "Hibernate:");
    }

    @Test
    void failedSignInLeavesNoEmailInTheLogs(CapturedOutput output) throws Exception {
        send("/api/auth/register", email, "secret123").andExpect(status().isOk());

        send("/api/auth/login", email, "wrong-password").andExpect(status().isUnauthorized());
        send("/api/auth/login", "missing-" + email, "secret123").andExpect(status().isUnauthorized());

        assertThat(output.getAll()).doesNotContain(email);
    }

    @Test
    void invalidTokenIsRejectedWithoutAStackTrace(CapturedOutput output) throws Exception {
        mockMvc.perform(post("/api/auth/refresh").header(HttpHeaders.AUTHORIZATION, "Bearer not-a-token"))
                .andExpect(status().isUnauthorized());

        assertThat(output.getAll()).doesNotContain("MalformedJwtException", "DEBUG");
    }
}
