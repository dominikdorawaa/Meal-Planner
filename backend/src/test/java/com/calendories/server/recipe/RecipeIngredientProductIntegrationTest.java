package com.calendories.server.recipe;

import com.calendories.server.TestcontainersConfiguration;
import com.calendories.server.auth.JwtService;
import com.calendories.server.product.Product;
import com.calendories.server.product.ProductRepository;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.UUID;

import static org.hamcrest.Matchers.hasItem;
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
class RecipeIngredientProductIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ProductRepository productRepository;

    @Autowired
    private ObjectMapper objectMapper;

    private String bearer() {
        User user = new User();
        user.setEmail("user-" + UUID.randomUUID() + "@example.com");
        user.setPasswordHash("hash");
        user.setRole(UserRole.USER);
        user = userRepository.save(user);
        return "Bearer " + jwtService.generateToken(user.getId(), user.getEmail());
    }

    private Product saveProduct() {
        return saveProduct("Cream");
    }

    private Product saveProduct(String name) {
        Product product = new Product();
        product.setName(name);
        product.setKcal(186.0);
        product.setProtein(2.6);
        product.setFat(18.0);
        product.setCarbs(3.4);
        product.setSaturatedFat(12.0);
        product.setSugars(3.4);
        product.setFiber(0.0);
        product.setSalt(0.1);
        return productRepository.save(product);
    }

    private Product saveSalt() {
        Product salt = new Product();
        salt.setName("Salt");
        salt.setKcal(0.0);
        salt.setProtein(0.0);
        salt.setFat(0.0);
        salt.setCarbs(0.0);
        salt.setSalt(100.0);
        return productRepository.save(salt);
    }

    private static String recipeJson(String name, String productId, String saltProduct) {
        return "{\"name\":\"" + name + "\",\"portions\":2,\"ingredients\":["
                + "{\"name\":\"Cream\",\"amount\":200,\"unit\":\"g\",\"product\":{\"id\":\"" + productId + "\"}},"
                + "{\"name\":\"Salt\",\"amount\":1,\"unit\":\"g\"" + saltProduct + "}]}";
    }

    private String recipeJson(String name, String productId) {
        return recipeJson(name, productId, ",\"product\":{\"id\":\"" + saveSalt().getId() + "\"}");
    }

    private String createRecipe(String token, String productId) throws Exception {
        String body = mockMvc.perform(post("/api/recipes")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(recipeJson("Sauce", productId)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode recipe = objectMapper.readTree(body);
        return recipe.get("id").asString();
    }

    @Test
    void startsIngredientNamesWithACapitalLetterWhenSavingARecipe() throws Exception {
        String token = bearer();
        String productId = saveProduct().getId().toString();
        String saltId = saveSalt().getId().toString();
        String lowercase = "{\"name\":\"Sos\",\"portions\":2,\"ingredients\":["
                + "{\"name\":\"śmietana\",\"amount\":200,\"unit\":\"g\",\"product\":{\"id\":\"" + productId + "\"}},"
                + "{\"name\":\"sól\",\"amount\":1,\"unit\":\"g\",\"product\":{\"id\":\"" + saltId + "\"}}]}";

        String body = mockMvc.perform(post("/api/recipes")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(lowercase))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ingredients[0].name").value("Śmietana"))
                .andExpect(jsonPath("$.ingredients[1].name").value("Sól"))
                .andReturn().getResponse().getContentAsString();
        String recipeId = objectMapper.readTree(body).get("id").asString();

        mockMvc.perform(put("/api/recipes/" + recipeId)
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(lowercase.replace("śmietana", "żółtko")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ingredients[0].name").value("Żółtko"));
    }

    @Test
    void keepsIngredientSectionsAndOrderAfterSavingAndEditing() throws Exception {
        String token = bearer();
        String oilId = saveProduct("Oil").getId().toString();
        String chickenId = saveProduct("Chicken").getId().toString();
        String yogurtId = saveProduct("Yogurt").getId().toString();
        String sectioned = "{\"name\":\"Chicken\",\"portions\":2,\"ingredients\":["
                + "{\"name\":\"Oil\",\"amount\":20,\"unit\":\"g\",\"section\":\"Marynata\",\"product\":{\"id\":\"" + oilId + "\"}},"
                + "{\"name\":\"Chicken\",\"amount\":500,\"unit\":\"g\",\"section\":\"Marynata\",\"product\":{\"id\":\"" + chickenId + "\"}},"
                + "{\"name\":\"Yogurt\",\"amount\":150,\"unit\":\"g\",\"section\":\"Sos\",\"product\":{\"id\":\"" + yogurtId + "\"}},"
                + "{\"name\":\"Oil\",\"amount\":10,\"unit\":\"g\",\"section\":\"Sos\",\"product\":{\"id\":\"" + oilId + "\"}}]}";

        String body = mockMvc.perform(post("/api/recipes")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(sectioned))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String recipeId = objectMapper.readTree(body).get("id").asString();

        mockMvc.perform(get("/api/recipes/" + recipeId).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.ingredients[0].name").value("Oil"))
                .andExpect(jsonPath("$.ingredients[0].section").value("Marynata"))
                .andExpect(jsonPath("$.ingredients[1].name").value("Chicken"))
                .andExpect(jsonPath("$.ingredients[2].name").value("Yogurt"))
                .andExpect(jsonPath("$.ingredients[3].amount").value(10.0))
                .andExpect(jsonPath("$.ingredients[3].section").value("Sos"))
                .andExpect(jsonPath("$.ingredients[0].position").doesNotExist());

        String oneSection = sectioned.replace("\"Marynata\"", "\"Sos\"");
        mockMvc.perform(put("/api/recipes/" + recipeId)
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(oneSection))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/recipes/" + recipeId).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.ingredients.length()").value(4))
                .andExpect(jsonPath("$.ingredients[0].section").value(nullValue()))
                .andExpect(jsonPath("$.ingredients[3].section").value(nullValue()));
    }

    @Test
    void keepsTheProductOfEachIngredientWithItsNutrients() throws Exception {
        String token = bearer();
        Product product = saveProduct();
        String recipeId = createRecipe(token, product.getId().toString());

        mockMvc.perform(get("/api/recipes/" + recipeId).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ingredients[?(@.name == 'Cream')].product.id").value(product.getId().toString()))
                .andExpect(jsonPath("$.ingredients[?(@.name == 'Cream')].product.saturated_fat").value(12.0))
                .andExpect(jsonPath("$.ingredients[?(@.name == 'Salt')].product.name").value("Salt"));
    }

    @Test
    void rejectsANewRecipeWithAnIngredientWithoutAProduct() throws Exception {
        String token = bearer();
        String productId = saveProduct().getId().toString();

        mockMvc.perform(post("/api/recipes")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "en")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(recipeJson("Sauce", productId, "")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Every recipe ingredient needs a product."));
        mockMvc.perform(post("/api/recipes")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "pl")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(recipeJson("Sauce", productId, ",\"product\":{}")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Każdy składnik przepisu musi mieć wybrany produkt."));
    }

    @Test
    void rejectsARecipeWithAnUnknownProduct() throws Exception {
        String token = bearer();

        mockMvc.perform(post("/api/recipes")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(recipeJson("Sauce", UUID.randomUUID().toString())))
                .andExpect(status().isBadRequest());
    }

    @Test
    void rejectsAnEditThatLeavesAnIngredientWithoutAProductAndKeepsTheRecipe() throws Exception {
        String token = bearer();
        Product product = saveProduct();
        String recipeId = createRecipe(token, product.getId().toString());

        mockMvc.perform(put("/api/recipes/" + recipeId)
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(recipeJson("Renamed", product.getId().toString(), "")))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/recipes/" + recipeId).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.name").value("Sauce"))
                .andExpect(jsonPath("$.ingredients.length()").value(2))
                .andExpect(jsonPath("$.ingredients[?(@.name == 'Salt')].product.name").value("Salt"));
    }

    @Test
    void linksProductsWhenARecipeIsUpdated() throws Exception {
        String token = bearer();
        Product product = saveProduct();
        Product lighterCream = saveProduct("Light cream");
        lighterCream.setSugars(2.0);
        productRepository.save(lighterCream);
        String recipeId = createRecipe(token, product.getId().toString());

        mockMvc.perform(put("/api/recipes/" + recipeId)
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(recipeJson("Sauce", lighterCream.getId().toString())))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/recipes/" + recipeId).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.ingredients[?(@.name == 'Cream')].product.sugars").value(2.0));
    }

    @Test
    void recipeNutritionFollowsItsProducts() throws Exception {
        String token = bearer();
        Product product = saveProduct();
        String recipeId = createRecipe(token, product.getId().toString());

        mockMvc.perform(get("/api/recipes/" + recipeId).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.kcal").value(186.0))
                .andExpect(jsonPath("$.fat").value(18.0));

        product.setKcal(200.0);
        productRepository.save(product);

        mockMvc.perform(get("/api/recipes/" + recipeId).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.kcal").value(200.0))
                .andExpect(jsonPath("$.protein").value(2.6));
    }

    @Test
    void keepsNutritionAndAllowsSavingAfterAnOwnProductIsDeleted() throws Exception {
        String token = bearer();
        String body = mockMvc.perform(post("/api/products")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Cream\",\"kcal\":186,\"protein\":2.6,\"fat\":18,\"carbs\":3.4}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String productId = objectMapper.readTree(body).get("id").asString();
        String recipeId = createRecipe(token, productId);

        mockMvc.perform(delete("/api/products/" + productId).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().is2xxSuccessful());

        mockMvc.perform(get("/api/products/own").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mockMvc.perform(get("/api/recipes/" + recipeId).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kcal").value(186.0))
                .andExpect(jsonPath("$.protein").value(2.6))
                .andExpect(jsonPath("$.fat").value(18.0))
                .andExpect(jsonPath("$.carbs").value(3.4))
                .andExpect(jsonPath("$.ingredients[0].product.deleted").value(true));
        mockMvc.perform(put("/api/recipes/" + recipeId)
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(recipeJson("Renamed", productId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Renamed"))
                .andExpect(jsonPath("$.kcal").value(186.0));
    }

    @Test
    void keepsTheIngredientWhenItsProductIsRemoved() throws Exception {
        String token = bearer();
        Product product = saveProduct();
        String recipeId = createRecipe(token, product.getId().toString());

        productRepository.deleteById(product.getId());

        mockMvc.perform(get("/api/recipes/" + recipeId).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ingredients.length()").value(2))
                .andExpect(jsonPath("$.ingredients[?(@.name == 'Cream')].product").value(hasItem(
                        nullValue())));
    }
}
