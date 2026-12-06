package com.calendories.server.recipe;

import com.calendories.server.TestcontainersConfiguration;
import com.calendories.server.auth.JwtService;
import com.calendories.server.user.User;
import com.calendories.server.user.UserRepository;
import com.calendories.server.user.UserRole;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.nullValue;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class RecipeSourceUrlIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ObjectMapper objectMapper;

    private String bearer() {
        User user = new User();
        user.setEmail("source-" + UUID.randomUUID() + "@example.com");
        user.setPasswordHash("hash");
        user.setRole(UserRole.USER);
        user = userRepository.save(user);
        return "Bearer " + jwtService.generateToken(user.getId(), user.getEmail());
    }

    private String create(String token, String extra) throws Exception {
        String body = mockMvc.perform(post("/api/recipes")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Casserole\",\"ingredients\":[]" + extra + "}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).get("id").asString();
    }

    @Test
    void storesAndChangesTheSourceLink() throws Exception {
        String token = bearer();
        String id = create(token, ",\"source_url\":\" https://www.kwestiasmaku.com/przepis/omlet \"");

        mockMvc.perform(get("/api/recipes/" + id).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.source_url").value("https://www.kwestiasmaku.com/przepis/omlet"));

        mockMvc.perform(put("/api/recipes/" + id)
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Casserole\",\"ingredients\":[],\"source_url\":\"  \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.source_url").value(nullValue()));
    }

    @Test
    void keepsRecipesWithoutSource() throws Exception {
        String token = bearer();
        String id = create(token, "");

        mockMvc.perform(get("/api/recipes/" + id).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.source_url").value(nullValue()));
    }

    @ParameterizedTest
    @ValueSource(strings = {"javascript:alert(1)", "ftp://example.com/omlet", "kwestiasmaku.com/omlet", "https://exa mple.com"})
    void rejectsSourcesThatAreNotWebLinks(String source) throws Exception {
        mockMvc.perform(post("/api/recipes")
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("name", "Casserole",
                                "ingredients", List.of(), "source_url", source))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Link do źródła musi zaczynać się od http:// lub https://."));
    }

    @Test
    void rejectsTooLongSources() throws Exception {
        String source = "https://example.com/" + "a".repeat(RecipeService.MAX_SOURCE_URL_LENGTH);

        mockMvc.perform(post("/api/recipes")
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Casserole\",\"ingredients\":[],\"source_url\":\"" + source + "\"}"))
                .andExpect(status().isBadRequest());
    }
}
