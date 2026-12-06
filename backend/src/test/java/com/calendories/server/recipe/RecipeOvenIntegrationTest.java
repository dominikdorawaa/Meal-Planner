package com.calendories.server.recipe;

import com.calendories.server.TestcontainersConfiguration;
import com.calendories.server.auth.JwtService;
import com.calendories.server.user.User;
import com.calendories.server.user.UserRepository;
import com.calendories.server.user.UserRole;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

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
class RecipeOvenIntegrationTest {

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
        user.setEmail("oven-" + UUID.randomUUID() + "@example.com");
        user.setPasswordHash("hash");
        user.setRole(UserRole.USER);
        user = userRepository.save(user);
        return "Bearer " + jwtService.generateToken(user.getId(), user.getEmail());
    }

    private String create(String token, String oven) throws Exception {
        String body = mockMvc.perform(post("/api/recipes")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Casserole\",\"ingredients\":[]" + oven + "}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).get("id").asString();
    }

    @Test
    void storesOvenTemperatureAndMode() throws Exception {
        String token = bearer();
        String id = create(token, ",\"oven_temperature\":180,\"oven_time\":35,\"oven_mode\":\"FAN\"");

        mockMvc.perform(get("/api/recipes/" + id).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.oven_temperature").value(180))
                .andExpect(jsonPath("$.oven_time").value(35))
                .andExpect(jsonPath("$.oven_mode").value("FAN"));
    }

    @Test
    void capsTemperatureAndDropsNonPositiveOnes() throws Exception {
        String token = bearer();
        String id = create(token, ",\"oven_temperature\":450,\"oven_time\":5000,\"oven_mode\":\"GRILL\"");

        mockMvc.perform(get("/api/recipes/" + id).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.oven_temperature").value(RecipeService.MAX_OVEN_TEMPERATURE))
                .andExpect(jsonPath("$.oven_time").value(RecipeService.MAX_OVEN_TIME));

        mockMvc.perform(put("/api/recipes/" + id)
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Casserole\",\"ingredients\":[],\"oven_temperature\":0,\"oven_time\":0,\"oven_mode\":null}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.oven_temperature").value(nullValue()))
                .andExpect(jsonPath("$.oven_time").value(nullValue()))
                .andExpect(jsonPath("$.oven_mode").value(nullValue()));
    }

    @Test
    void storesAirFryerWithoutOvenMode() throws Exception {
        String token = bearer();
        String id = create(token, ",\"oven_temperature\":190,\"oven_mode\":\"FAN\",\"appliance\":\"AIR_FRYER\"");

        mockMvc.perform(get("/api/recipes/" + id).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.appliance").value("AIR_FRYER"))
                .andExpect(jsonPath("$.oven_temperature").value(190))
                .andExpect(jsonPath("$.oven_mode").value(nullValue()));

        mockMvc.perform(put("/api/recipes/" + id)
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Casserole\",\"ingredients\":[],\"oven_temperature\":180,"
                                + "\"oven_mode\":\"GRILL\",\"appliance\":\"OVEN\"}"))
                .andExpect(jsonPath("$.appliance").value("OVEN"))
                .andExpect(jsonPath("$.oven_mode").value("GRILL"));
    }

    @Test
    void keepsRecipesWithoutOven() throws Exception {
        String token = bearer();
        String id = create(token, "");

        mockMvc.perform(get("/api/recipes/" + id).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.oven_temperature").value(nullValue()))
                .andExpect(jsonPath("$.oven_mode").value(nullValue()));
    }
}
