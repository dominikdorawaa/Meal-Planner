package com.mealories.server.auth;

import com.mealories.server.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "auth.password-sign-in=false")
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class PasswordSignInOffIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void registeringWithAPasswordIsRefused() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"off-" + UUID.randomUUID() + "@example.com\",\"name\":\"Alice\",\"password\":\"secret123\"}"))
                .andExpect(status().isGone());
    }

    @Test
    void signingInWithAPasswordIsRefused() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"someone@example.com\",\"password\":\"secret123\"}"))
                .andExpect(status().isGone());
    }
}
