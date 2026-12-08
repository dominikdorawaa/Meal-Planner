package com.calendories.server.meal;

import com.calendories.server.TestcontainersConfiguration;
import com.calendories.server.auth.JwtService;
import com.calendories.server.user.User;
import com.calendories.server.user.UserRepository;
import com.calendories.server.user.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.ObjectMapper;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class PlanAndShoppingOwnershipIntegrationTest {

    private static final String MEAL = "\"meal_date\":\"2026-12-08\",\"meal_type\":\"lunch\"";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ObjectMapper objectMapper;

    private String owner;
    private String stranger;

    @BeforeEach
    void createUsers() {
        owner = bearer();
        stranger = bearer();
    }

    private String bearer() {
        return bearer(UserRole.USER);
    }

    private String bearer(UserRole role) {
        User user = new User();
        user.setEmail("ownership-" + UUID.randomUUID() + "@example.com");
        user.setPasswordHash("hash");
        user.setRole(role);
        user = userRepository.save(user);
        return "Bearer " + jwtService.generateToken(user.getId(), user.getEmail());
    }

    private ResultActions send(String method, String path, String body, String bearer) throws Exception {
        var request = request(HttpMethod.valueOf(method), path).header(HttpHeaders.ACCEPT_LANGUAGE, "en");
        if (bearer != null) {
            request.header(HttpHeaders.AUTHORIZATION, bearer);
        }
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return mockMvc.perform(request);
    }

    private String create(String path, String body, String bearer) throws Exception {
        String response = send("POST", path, body, bearer)
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(response).get("id").asString();
    }

    private String createProduct(String bearer) throws Exception {
        return create("/api/products", "{\"name\":\"Private product\",\"unit\":\"100g\",\"kcal\":101,\"protein\":5,"
                + "\"fat\":5,\"carbs\":9}", bearer);
    }

    private String createRecipe(String bearer) throws Exception {
        return create("/api/recipes", "{\"name\":\"Private recipe\",\"portions\":1,\"ingredients\":[]}", bearer);
    }

    @ParameterizedTest
    @CsvSource({
            "/api/meals, PUT, manual_name",
            "/api/meals, DELETE, manual_name",
            "/api/shopping-list, PATCH, ingredient_name",
            "/api/shopping-list, DELETE, ingredient_name"
    })
    void onlyTheOwnerChangesAnEntry(String path, String method, String nameField) throws Exception {
        String id = create(path, "{" + MEAL + ",\"" + nameField + "\":\"Mine\"}", owner);
        String change = "{\"" + nameField + "\":\"Changed\",\"is_checked\":true}";

        send(method, path + "/" + id, change, null)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Authentication required."));
        send(method, path + "/" + id, change, stranger).andExpect(status().isNotFound());
        send("GET", path, null, owner)
                .andExpect(jsonPath("$[0]." + nameField).value("Mine"));

        send(method, path + "/" + id, change, owner).andExpect(status().isOk());
    }

    @ParameterizedTest
    @CsvSource({"/api/meals, manual_name", "/api/shopping-list, ingredient_name"})
    void addingWithAnExistingIdCreatesANewEntry(String path, String nameField) throws Exception {
        String id = create(path, "{" + MEAL + ",\"" + nameField + "\":\"Mine\"}", owner);

        String added = create(path, "{\"id\":\"" + id + "\"," + MEAL + ",\"" + nameField + "\":\"Other\"}", stranger);

        assertThat(added).isNotEqualTo(id);
        send("GET", path, null, owner)
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0]." + nameField).value("Mine"));
    }

    @Test
    void addingARecipeToTheShoppingListWithAnExistingIdCreatesANewEntry() throws Exception {
        String body = "\"recipe\":{\"id\":\"%s\"},\"portions\":1}";
        String id = create("/api/shopping-list/recipes", "{" + body.formatted(createRecipe(owner)), owner);

        String added = create("/api/shopping-list/recipes",
                "{\"id\":\"" + id + "\"," + body.formatted(createRecipe(stranger)), stranger);

        assertThat(added).isNotEqualTo(id);
        send("GET", "/api/shopping-list/recipes", null, owner).andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void privateProductsCanBeUsedOnlyByTheirAuthorAndAdmins() throws Exception {
        String product = "{\"id\":\"" + createProduct(owner) + "\"}";
        String meal = "{" + MEAL + ",\"product\":" + product + "}";
        String recipe = "{\"name\":\"Recipe\",\"portions\":1,\"ingredients\":[{\"name\":\"Product\",\"amount\":100,"
                + "\"unit\":\"g\",\"product\":" + product + "}]}";

        send("POST", "/api/meals", meal, stranger).andExpect(status().isNotFound());
        send("POST", "/api/recipes", recipe, stranger).andExpect(status().isBadRequest());

        String admin = bearer(UserRole.ADMIN);
        send("POST", "/api/meals", meal, admin).andExpect(status().isOk());
        send("POST", "/api/recipes", recipe, admin).andExpect(status().isOk());
        send("POST", "/api/meals", meal, owner)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.product.name").value("Private product"));
        send("POST", "/api/recipes", recipe, owner).andExpect(status().isOk());
    }

    @ParameterizedTest
    @CsvSource({"/api/meals", "/api/shopping-list", "/api/shopping-list/recipes"})
    void privateRecipesCanBeUsedOnlyByTheirAuthor(String path) throws Exception {
        String body = "{" + MEAL + ",\"ingredient_name\":\"Milk\",\"recipe\":{\"id\":\"" + createRecipe(owner) + "\"}}";

        send("POST", path, body, stranger).andExpect(status().isNotFound());

        send("POST", path, body, owner)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recipe.name").value("Private recipe"));
    }

    @Test
    void clearingTheShoppingListKeepsListsOfOtherUsers() throws Exception {
        create("/api/shopping-list", "{\"ingredient_name\":\"Milk\"}", owner);
        create("/api/shopping-list", "{\"ingredient_name\":\"Bread\"}", stranger);

        send("DELETE", "/api/shopping-list/clear", null, stranger).andExpect(status().isOk());

        send("GET", "/api/shopping-list", null, stranger).andExpect(jsonPath("$.length()").value(0));
        send("GET", "/api/shopping-list", null, owner).andExpect(jsonPath("$[0].ingredient_name").value("Milk"));
    }

    @Test
    void shoppingListRecipeNeedsARecipe() throws Exception {
        send("POST", "/api/shopping-list/recipes", "{\"portions\":1}", owner).andExpect(status().isBadRequest());
    }

    @Test
    void referencesWithoutAnIdAreIgnored() throws Exception {
        send("POST", "/api/meals", "{" + MEAL + ",\"recipe\":{},\"product\":{}}", owner)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recipe").doesNotExist())
                .andExpect(jsonPath("$.product").doesNotExist());
    }

    @Test
    void unknownAddressesNeedSigningIn() throws Exception {
        send("GET", "/api/not-existing", null, null).andExpect(status().isUnauthorized());
        send("GET", "/api/not-existing", null, owner).andExpect(status().isNotFound());
    }
}
