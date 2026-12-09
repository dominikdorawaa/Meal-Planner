package com.mealories.server.handler;

import com.mealories.server.TestcontainersConfiguration;
import com.mealories.server.auth.JwtService;
import com.mealories.server.config.LocaleConfig;
import com.mealories.server.product.Product;
import com.mealories.server.product.ProductRepository;
import com.mealories.server.user.User;
import com.mealories.server.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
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
import tools.jackson.databind.json.JsonMapper;

import java.util.Locale;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class InvalidInputIntegrationTest {

    private static final String TOO_LONG = "a".repeat(256);
    private static final String LONGEST = "a".repeat(255);

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private MessageSource messageSource;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ProductRepository productRepository;

    private String token;
    private UUID productId;

    @BeforeEach
    void saveUserAndProduct() {
        User user = new User();
        user.setEmail("user-" + UUID.randomUUID() + "@example.com");
        user.setPasswordHash("hash");
        userRepository.save(user);
        token = jwtService.generateToken(user.getId(), user.getEmail());
        Product product = new Product();
        product.setName("Oats");
        product.setKcal(370.0);
        productId = productRepository.save(product).getId();
    }

    private ResultActions send(String method, String path, String body, String language) throws Exception {
        return mockMvc.perform(request(HttpMethod.valueOf(method), path)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .header(HttpHeaders.ACCEPT_LANGUAGE, language)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private void expectRejected(String method, String path, String body, String messageKey) throws Exception {
        for (Locale locale : new Locale[] {LocaleConfig.DEFAULT_LOCALE, Locale.ENGLISH}) {
            send(method, path, body, locale.getLanguage())
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value(messageSource.getMessage(messageKey, null, locale)));
        }
    }

    private String createdId(String path, String body) throws Exception {
        String response = send("POST", path, body, "en").andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return JsonMapper.shared().readTree(response).get("id").asString();
    }

    private static String meal(String fields) {
        return "{\"meal_date\":\"2026-10-14\",\"meal_type\":\"lunch\"" + fields + "}";
    }

    private String ingredient(String fields) {
        return "{\"product\":{\"id\":\"" + productId + "\"}" + fields + "}";
    }

    private String recipeWithIngredient(String ingredient) {
        return "{\"name\":\"Porridge\",\"ingredients\":[" + ingredient + "]}";
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "{\"name\":null}", "{\"name\":\"  \"}"})
    void rejectsRecipeWithoutName(String body) throws Exception {
        String id = createdId("/api/recipes", "{\"name\":\"Porridge\"}");

        expectRejected("POST", "/api/recipes", body, "recipe.name-missing");
        expectRejected("PUT", "/api/recipes/" + id, body, "recipe.name-missing");

        mockMvc.perform(get("/api/recipes/" + id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(jsonPath("$.name").value("Porridge"));
    }

    @Test
    void rejectsTooLongRecipeName() throws Exception {
        expectRejected("POST", "/api/recipes", "{\"name\":\"" + TOO_LONG + "\"}", "validation.name.too-long");
    }

    @Test
    void acceptsTheLongestAllowedName() throws Exception {
        send("POST", "/api/recipes", "{\"name\":\"" + LONGEST + "\"}", "en")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value(LONGEST));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            ",\"name\":\"Oats\",\"unit\":\"g\"",
            ",\"name\":\"Oats\",\"amount\":100",
            ",\"name\":\"Oats\",\"amount\":100,\"unit\":\" \"",
            ",\"name\":\"Oats\",\"amount\":-1,\"unit\":\"g\"",
            ",\"name\":\"Oats\",\"amount\":\"NaN\",\"unit\":\"g\""
    })
    void rejectsIngredientWithoutAmount(String fields) throws Exception {
        expectRejected("POST", "/api/recipes", recipeWithIngredient(ingredient(fields)), "recipe.ingredient-amount-missing");
    }

    @Test
    void rejectsIngredientWithoutName() throws Exception {
        expectRejected("POST", "/api/recipes", recipeWithIngredient(ingredient(",\"amount\":1,\"unit\":\"g\"")),
                "recipe.ingredient-name-missing");
    }

    @Test
    void rejectsTooLongIngredientName() throws Exception {
        expectRejected("POST", "/api/recipes",
                recipeWithIngredient(ingredient(",\"name\":\"" + TOO_LONG + "\",\"amount\":1,\"unit\":\"g\"")),
                "validation.name.too-long");
    }

    @Test
    void rejectsEmptyIngredientEntry() throws Exception {
        expectRejected("POST", "/api/recipes", recipeWithIngredient("null"), "recipe.ingredient-product-required");
    }

    @ParameterizedTest
    @ValueSource(strings = {"kcal", "protein", "fat", "carbs"})
    void rejectsNegativeRecipeAndMealNutrition(String nutrient) throws Exception {
        expectRejected("POST", "/api/recipes", "{\"name\":\"Porridge\",\"" + nutrient + "\":-1}",
                "validation.nutrition.negative");
        String mealId = createdId("/api/meals", meal(",\"manual_name\":\"Snack\""));
        String fields = ",\"manual_" + nutrient + "\":-0.5";
        expectRejected("POST", "/api/meals", meal(fields), "validation.nutrition.negative");
        expectRejected("PUT", "/api/meals/" + mealId, meal(fields), "validation.nutrition.negative");
    }

    @ParameterizedTest
    @ValueSource(strings = {"kcal", "protein", "fat", "carbs"})
    void rejectsNegativeRecipeNutritionHiddenBehindIngredients(String nutrient) throws Exception {
        String recipeId = createdId("/api/recipes", "{\"name\":\"Porridge\"}");
        String body = "{\"name\":\"Porridge\",\"" + nutrient + "\":-1,\"ingredients\":[{\"name\":\"Oats\",\"amount\":100,"
                + "\"unit\":\"g\",\"product\":{\"id\":\"" + productId
                + "\",\"kcal\":100,\"protein\":5,\"fat\":5,\"carbs\":8}}]}";

        expectRejected("POST", "/api/recipes", body, "validation.nutrition.negative");
        expectRejected("PUT", "/api/recipes/" + recipeId, body, "validation.nutrition.negative");
    }

    @ParameterizedTest
    @ValueSource(strings = {"0", "-1", "\"NaN\""})
    void rejectsPortionsThatAreNotPositive(String portions) throws Exception {
        String recipeId = createdId("/api/recipes", "{\"name\":\"Porridge\"}");
        String mealId = createdId("/api/meals", meal(""));

        expectRejected("POST", "/api/recipes", "{\"name\":\"Porridge\",\"portions\":" + portions + "}",
                "validation.portions.not-positive");
        expectRejected("POST", "/api/meals", meal(",\"portions_consumed\":" + portions), "validation.portions.not-positive");
        expectRejected("PUT", "/api/meals/" + mealId, "{\"portions_consumed\":" + portions + "}",
                "validation.portions.not-positive");
        expectRejected("POST", "/api/shopping-list/recipes",
                "{\"recipe\":{\"id\":\"" + recipeId + "\"},\"portions\":" + portions + "}",
                "validation.portions.not-positive");
    }

    @Test
    void acceptsMissingPortionsAndZeroNutrition() throws Exception {
        send("POST", "/api/meals", meal(",\"portions_consumed\":null,\"manual_kcal\":0"), "en").andExpect(status().isOk());
        send("POST", "/api/recipes", "{\"name\":\"Water\",\"portions\":null,\"kcal\":0}", "en").andExpect(status().isOk());
    }

    @ParameterizedTest
    @ValueSource(strings = {"", ",\"meal_type\":null", ",\"meal_type\":\" \""})
    void rejectsMealWithoutType(String type) throws Exception {
        expectRejected("POST", "/api/meals", "{\"meal_date\":\"2026-10-14\"" + type + "}", "meal.type-missing");
    }

    @Test
    void rejectsMealWithoutDate() throws Exception {
        expectRejected("POST", "/api/meals", "{\"meal_type\":\"lunch\"}", "meal.date-missing");
    }

    @Test
    void rejectsTooLongMealNames() throws Exception {
        String mealId = createdId("/api/meals", meal(""));

        expectRejected("POST", "/api/meals", meal(",\"manual_name\":\"" + TOO_LONG + "\""), "validation.name.too-long");
        expectRejected("PUT", "/api/meals/" + mealId, "{\"manual_name\":\"" + TOO_LONG + "\"}", "validation.name.too-long");
        expectRejected("POST", "/api/meals", "{\"meal_date\":\"2026-10-14\",\"meal_type\":\"" + TOO_LONG + "\"}",
                "validation.name.too-long");
    }

    @ParameterizedTest
    @ValueSource(strings = {"name", "brand"})
    void rejectsTooLongProductNames(String field) throws Exception {
        String other = field.equals("name") ? "" : "\"name\":\"Oats\",";
        String body = "{" + other + "\"" + field + "\":\"" + TOO_LONG
                + "\",\"kcal\":100,\"protein\":5,\"fat\":5,\"carbs\":8.75}";

        expectRejected("POST", "/api/products", body, "validation.name.too-long");
        expectRejected("POST", "/api/products/" + productId + "/own-version", body, "validation.name.too-long");
    }

    @Test
    void rejectsShoppingItemWithoutNameOrWithTooLongName() throws Exception {
        expectRejected("POST", "/api/shopping-list", "{}", "shopping.item-name-missing");
        expectRejected("POST", "/api/shopping-list", "{\"ingredient_name\":\" \"}", "shopping.item-name-missing");
        expectRejected("POST", "/api/shopping-list", "{\"ingredient_name\":\"" + TOO_LONG + "\"}",
                "validation.name.too-long");
    }

    @ParameterizedTest
    @CsvSource({
            "age, validation.profile.negative",
            "weight, validation.profile.negative",
            "target_weight, validation.profile.negative",
            "height, validation.profile.negative",
            "target_kcal, validation.nutrition.negative",
            "target_protein, validation.nutrition.negative",
            "target_fat, validation.nutrition.negative",
            "target_carbs, validation.nutrition.negative",
            "target_protein_min, validation.nutrition.negative",
            "target_protein_max, validation.nutrition.negative",
            "target_fat_min, validation.nutrition.negative",
            "target_fat_max, validation.nutrition.negative",
            "target_carbs_min, validation.nutrition.negative",
            "target_carbs_max, validation.nutrition.negative"
    })
    void rejectsNegativeProfileValues(String field, String messageKey) throws Exception {
        expectRejected("PUT", "/api/profile", "{\"" + field + "\":-1}", messageKey);
        send("POST", "/api/profile/health-consent", "", "en").andExpect(status().isOk());
        send("PUT", "/api/profile", "{\"" + field + "\":1}", "en").andExpect(status().isOk());
    }

    @Test
    void rejectsTooLongUserNames() throws Exception {
        expectRejected("PUT", "/api/profile", "{\"display_name\":\"" + TOO_LONG + "\"}", "validation.name.too-long");
        expectRejected("POST", "/api/auth/register",
                "{\"email\":\"alice@example.com\",\"password\":\"secret123\",\"name\":\"" + TOO_LONG + "\"}",
                "validation.name.too-long");
    }
}
