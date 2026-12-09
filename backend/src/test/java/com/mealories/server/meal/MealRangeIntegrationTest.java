package com.mealories.server.meal;

import com.mealories.server.TestcontainersConfiguration;
import com.mealories.server.auth.ClerkTokens;
import com.mealories.server.product.MeasureKindRepository;
import com.mealories.server.product.Product;
import com.mealories.server.product.ProductRepository;
import com.mealories.server.recipe.Recipe;
import com.mealories.server.recipe.RecipeImage;
import com.mealories.server.recipe.RecipeIngredient;
import com.mealories.server.recipe.RecipeService;
import com.mealories.server.user.User;
import com.mealories.server.user.UserRepository;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.json.JsonMapper;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
import java.util.zip.GZIPInputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.jpa.properties.hibernate.generate_statistics=true"
})
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class MealRangeIntegrationTest {

    private static final LocalDate DAY = LocalDate.of(2026, 10, 14);
    private static final int MAX_LIST_QUERIES = 9;

    @DynamicPropertySource
    static void clerkProperties(DynamicPropertyRegistry registry) {
        TestcontainersConfiguration.clerkProperties(registry);
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ProductRepository productRepository;

    @Autowired
    private MeasureKindRepository measureKindRepository;

    @Autowired
    private RecipeService recipeService;

    @Autowired
    private UserMealRepository mealRepository;

    @Autowired
    private EntityManagerFactory entityManagerFactory;

    @LocalServerPort
    private int port;

    private User user;
    private String bearer;

    @BeforeEach
    void signIn() {
        user = saveUser();
        bearer = bearer(user);
    }

    private User saveUser() {
        User saved = new User();
        saved.setEmail("meal-range-" + UUID.randomUUID() + "@example.com");
        return userRepository.save(saved);
    }

    private String bearer(User owner) {
        return "Bearer " + ClerkTokens.forUser(owner);
    }

    private Product saveProduct(String name) {
        Product product = new Product();
        product.setName(name);
        product.setKcal(100.0);
        product.addMeasure(measureKindRepository.findById("package").orElseThrow(), 250);
        return productRepository.save(product);
    }

    private Recipe saveRecipe(String name) {
        Recipe recipe = new Recipe();
        recipe.setName(name);
        recipe.setImages(List.of(new RecipeImage("https://cdn.example.com/" + UUID.randomUUID() + ".jpg", 50.0, 50.0)));
        RecipeIngredient ingredient = new RecipeIngredient();
        ingredient.setName("Oats");
        ingredient.setAmount(100.0);
        ingredient.setUnit("g");
        ingredient.setProduct(saveProduct("Ingredient of " + name));
        recipe.setIngredients(new ArrayList<>(List.of(ingredient)));
        return recipeService.create(recipe, user.getEmail());
    }

    private UserMeal saveMeal(LocalDate date, Product product, Recipe recipe) {
        UserMeal meal = new UserMeal();
        meal.setUser(user);
        meal.setMealDate(date);
        meal.setMealType("lunch");
        meal.setProduct(product);
        meal.setRecipe(recipe);
        return mealRepository.save(meal);
    }

    private ResultActions load(String path) throws Exception {
        return mockMvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, bearer));
    }

    private long countQueries(String path) throws Exception {
        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statistics.clear();
        load(path).andExpect(status().isOk());
        return statistics.getPrepareStatementCount();
    }

    @Test
    void returnsOnlyMealsFromTheGivenDays() throws Exception {
        IntStream.range(0, 5).forEach(offset -> saveMeal(DAY.plusDays(offset), null, null));

        load("/api/meals?from=2026-10-15&to=2026-10-17")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].meal_date", contains("2026-10-15", "2026-10-16", "2026-10-17")));
        load("/api/meals?from=2026-10-17").andExpect(jsonPath("$", hasSize(2)));
        load("/api/meals?to=2026-10-14").andExpect(jsonPath("$", hasSize(1)));
        load("/api/meals").andExpect(jsonPath("$", hasSize(5)));
    }

    @Test
    void rejectsMalformedRange() throws Exception {
        load("/api/meals?from=14.10").andExpect(status().isBadRequest());
    }

    @Test
    void returnsSingleOwnMeal() throws Exception {
        UserMeal meal = saveMeal(DAY, saveProduct("Yogurt"), null);

        load("/api/meals/" + meal.getId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.product.name").value("Yogurt"));

        bearer = bearer(saveUser());
        load("/api/meals/" + meal.getId()).andExpect(status().isNotFound());
    }

    @Test
    void listsEveryRecentlyUsedProductAndRecipeOnceWithTheLatestUse() throws Exception {
        Product yogurt = saveProduct("Yogurt");
        Product deleted = saveProduct("Deleted");
        Recipe soup = saveRecipe("Soup");
        saveMeal(DAY.minusYears(1), yogurt, null);
        saveMeal(DAY.minusYears(1), null, soup);
        saveMeal(DAY, deleted, null);
        saveMeal(DAY, null, null);
        saveMeal(DAY.plusDays(1), yogurt, null);
        deleted.setDeletedAt(OffsetDateTime.now());
        productRepository.save(deleted);

        load("/api/meals/recent")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].product.name").value("Yogurt"))
                .andExpect(jsonPath("$[0].product.measures", hasSize(2)))
                .andExpect(jsonPath("$[0].recipe").doesNotExist())
                .andExpect(jsonPath("$[0].created_at").isNotEmpty())
                .andExpect(jsonPath("$[1].recipe.id").value(soup.getId().toString()))
                .andExpect(jsonPath("$[1].recipe.ingredients").doesNotExist())
                .andExpect(jsonPath("$[1].created_at").isNotEmpty());

        bearer = bearer(saveUser());
        load("/api/meals/recent").andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void limitsRecentProductsButKeepsAllRecipes() throws Exception {
        int count = RecentMeals.MAX_PRODUCTS + 1;
        IntStream.range(0, count).forEach(index -> {
            saveMeal(DAY, saveProduct("Product " + index), null);
            saveMeal(DAY, null, saveRecipe("Recipe " + index));
        });

        load("/api/meals/recent")
                .andExpect(jsonPath("$[?(@.recipe.id)]", hasSize(count)))
                .andExpect(jsonPath("$[?(@.product.id)]", hasSize(RecentMeals.MAX_PRODUCTS)))
                .andExpect(jsonPath("$[0].recipe").isNotEmpty())
                .andExpect(jsonPath("$[1].product.name").value("Product " + (count - 1)));
    }

    @Test
    void loadsPlanRecipesAndRecentItemsWithFewQueries() throws Exception {
        IntStream.range(0, 20).forEach(index -> {
            saveMeal(DAY.plusDays(index), null, saveRecipe("Recipe " + index));
            saveMeal(DAY.plusDays(index), saveProduct("Product " + index), null);
        });
        load("/api/auth/me").andExpect(status().isOk());

        assertThat(countQueries("/api/meals")).isLessThanOrEqualTo(MAX_LIST_QUERIES);
        assertThat(countQueries("/api/recipes")).isLessThanOrEqualTo(MAX_LIST_QUERIES);
        assertThat(countQueries("/api/meals/recent")).isLessThanOrEqualTo(MAX_LIST_QUERIES);
    }

    @Test
    void compressesThePlan() throws Exception {
        IntStream.range(0, 10).forEach(index -> saveMeal(DAY, saveProduct("Product " + index), null));
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/meals"))
                .header(HttpHeaders.AUTHORIZATION, bearer)
                .header(HttpHeaders.ACCEPT_ENCODING, "gzip")
                .build();

        try (HttpClient client = HttpClient.newHttpClient()) {
            HttpResponse<byte[]> response = client.send(request, HttpResponse.BodyHandlers.ofByteArray());

            assertThat(response.headers().firstValue(HttpHeaders.CONTENT_ENCODING)).contains("gzip");
            byte[] json = new GZIPInputStream(new ByteArrayInputStream(response.body())).readAllBytes();
            assertThat(JsonMapper.shared().readTree(json).size()).isEqualTo(10);
            assertThat(response.body().length).isLessThan(json.length / 5);
        }
    }
}
