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

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class AuthLoggingIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    private final String email = "logging-" + UUID.randomUUID() + "@example.com";

    private ResultActions me(String token) throws Exception {
        return mockMvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
    }

    @Test
    void signingInAndSavingAProfileLeavesNoEmailOrSqlInTheLogs(CapturedOutput output) throws Exception {
        String token = ClerkTokens.token("user_" + UUID.randomUUID()).email(email, true).build();

        me(token).andExpect(status().isOk());
        mockMvc.perform(put("/api/profile")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"display_name\":\"Alice\"}"))
                .andExpect(status().isOk());

        assertThat(output.getAll()).doesNotContain(email, "DEBUG:", "Hibernate:");
    }

    @Test
    void rejectedSignInLeavesNoEmailInTheLogs(CapturedOutput output) throws Exception {
        me(ClerkTokens.token("user_" + UUID.randomUUID()).email(email, false).build())
                .andExpect(status().isUnauthorized());

        assertThat(output.getAll()).doesNotContain(email);
    }

    @Test
    void invalidTokenIsRejectedWithoutAStackTrace(CapturedOutput output) throws Exception {
        me("not-a-token").andExpect(status().isUnauthorized());

        assertThat(output.getAll()).doesNotContain("ParseException", "at com.nimbusds", "DEBUG");
    }
}
