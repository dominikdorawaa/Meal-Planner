package com.calendories.server.recipe;

import com.calendories.server.TestcontainersConfiguration;
import com.calendories.server.product.Product;
import com.calendories.server.product.ProductRepository;
import com.calendories.server.user.User;
import com.calendories.server.user.UserRepository;
import com.calendories.server.user.UserRole;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(properties = "spring.jpa.properties.hibernate.generate_statistics=true")
@Import(TestcontainersConfiguration.class)
class RecipeQueryCountIntegrationTest {

    private static final int INGREDIENTS = 12;

    @Autowired
    private RecipeService recipeService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ProductRepository productRepository;

    @Autowired
    private EntityManagerFactory entityManagerFactory;

    @Test
    void listsRecipesWithTheSameNumberOfQueriesNoMatterHowManyThereAre() {
        String email = saveUser();
        List<Product> products = saveProducts();
        recipeService.create(recipe(products), email);
        long queriesForOne = countQueries(() -> recipeService.findVisible(email));
        IntStream.range(0, 9).forEach(index -> recipeService.create(recipe(products), email));

        long queriesForTen = countQueries(() -> assertThat(recipeService.findVisible(email))
                .hasSize(10)
                .allSatisfy(recipe -> assertThat(recipe.getIngredients()).hasSize(INGREDIENTS)
                        .extracting(RecipeIngredient::getPosition).isSorted()));

        assertThat(queriesForTen).isEqualTo(queriesForOne);
    }

    @Test
    void loadsAllIngredientProductsTogetherWhenSavingARecipe() {
        String email = saveUser();
        List<Product> products = saveProducts();
        Recipe single = recipe(products.subList(0, 1));
        Recipe full = recipe(products);

        long queriesForOne = countQueries(() -> recipeService.create(single, email));
        long queriesForAll = countQueries(() -> recipeService.create(full, email));

        assertThat(queriesForAll).isEqualTo(queriesForOne);
    }

    @Test
    void loadsAllIngredientProductsTogetherWhenEditingARecipe() {
        String email = saveUser();
        List<Product> products = saveProducts();
        UUID id = recipeService.create(recipe(products.subList(0, 1)), email).getId();

        long queriesForOne = countQueries(() -> recipeService.update(id, recipe(products.subList(1, 2)), email));
        long queriesForAll = countQueries(() -> recipeService.update(id, recipe(products), email));

        assertThat(queriesForAll).isEqualTo(queriesForOne);
    }

    private long countQueries(Runnable action) {
        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statistics.clear();
        action.run();
        return statistics.getPrepareStatementCount();
    }

    private String saveUser() {
        User user = new User();
        user.setEmail("user-" + UUID.randomUUID() + "@example.com");
        user.setPasswordHash("hash");
        user.setRole(UserRole.USER);
        return userRepository.save(user).getEmail();
    }

    private List<Product> saveProducts() {
        return IntStream.range(0, INGREDIENTS).mapToObj(index -> {
            Product product = new Product();
            product.setName("Product " + index);
            product.setKcal(100.0);
            product.setProtein(5.0);
            product.setFat(5.0);
            product.setCarbs(5.0);
            return productRepository.save(product);
        }).toList();
    }

    private static Recipe recipe(List<Product> products) {
        Recipe recipe = new Recipe();
        recipe.setName("Stew");
        recipe.setIngredients(new ArrayList<>(products.stream().map(product -> {
            RecipeIngredient ingredient = new RecipeIngredient();
            ingredient.setName(product.getName());
            ingredient.setAmount(100.0);
            ingredient.setUnit("g");
            ingredient.setProduct(product);
            return ingredient;
        }).toList()));
        return recipe;
    }
}
