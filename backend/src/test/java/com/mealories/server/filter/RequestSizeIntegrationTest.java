package com.mealories.server.filter;

import com.mealories.server.TestcontainersConfiguration;
import com.mealories.server.auth.ClerkTokens;
import com.mealories.server.user.User;
import com.mealories.server.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublisher;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfiguration.class)
class RequestSizeIntegrationTest {

    private static final int ANONYMOUS_LIMIT = 16 * 1024;
    private static final int LIMIT = 256 * 1024;
    private static final String ORIGIN = "http://localhost:5173";

    @Autowired
    private UserRepository userRepository;

    @DynamicPropertySource
    static void clerkProperties(DynamicPropertyRegistry registry) {
        TestcontainersConfiguration.clerkProperties(registry);
    }

    @LocalServerPort
    private int port;

    private String token;

    @BeforeEach
    void signIn() {
        User user = new User();
        user.setEmail("request-size-" + UUID.randomUUID() + "@example.com");
        user = userRepository.save(user);
        token = ClerkTokens.forUser(user);
    }

    private static byte[] recipe(int size) {
        String start = "{\"name\":\"Soup\",\"portions\":1,\"steps\":[{\"text\":\"";
        String end = "\"}]}";
        return (start + "x".repeat(size - start.length() - end.length()) + end).getBytes(StandardCharsets.UTF_8);
    }

    private static BodyPublisher known(byte[] body) {
        return BodyPublishers.ofByteArray(body);
    }

    private static BodyPublisher chunked(byte[] body) {
        return BodyPublishers.ofInputStream(() -> new ByteArrayInputStream(body));
    }

    private HttpResponse<String> send(String method, String path, String contentType, BodyPublisher body, String token)
            throws IOException, InterruptedException {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("Content-Type", contentType)
                .header("Accept-Language", "en")
                .header("Origin", ORIGIN)
                .method(method, body);
        if (token != null) {
            request.header("Authorization", "Bearer " + token);
        }
        try (HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build()) {
            return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
        }
    }

    private int saveRecipeAnonymously(BodyPublisher body) throws Exception {
        return send("POST", "/api/recipes", "application/json", body, null).statusCode();
    }

    private int saveRecipe(BodyPublisher body) throws Exception {
        return send("POST", "/api/recipes", "application/json", body, token).statusCode();
    }

    @Test
    void acceptsRequestsUpToTheLimit() throws Exception {
        assertThat(saveRecipe(known(recipe(LIMIT)))).isEqualTo(200);
        assertThat(saveRecipe(chunked(recipe(LIMIT)))).isEqualTo(200);
    }

    @Test
    void rejectsLargerRequests() throws Exception {
        assertThat(saveRecipe(known(recipe(LIMIT + 1)))).isEqualTo(413);
        assertThat(saveRecipe(chunked(recipe(LIMIT + 1)))).isEqualTo(413);
    }

    @Test
    void rejectsLargeAnonymousRequestsAsUnauthenticated() throws Exception {
        assertThat(saveRecipeAnonymously(known(recipe(ANONYMOUS_LIMIT + 1)))).isEqualTo(401);
        assertThat(saveRecipeAnonymously(chunked(recipe(ANONYMOUS_LIMIT + 1)))).isEqualTo(401);
    }

    @Test
    void rejectsLargeFormsBeforeTheyAreParsed() throws Exception {
        byte[] form = new byte[LIMIT + 1];

        assertThat(send("PUT", "/api/profile", "application/x-www-form-urlencoded", chunked(form), token).statusCode())
                .isEqualTo(413);
    }

    @Test
    void letsTheAppReadTheReason() throws Exception {
        HttpResponse<String> response = send("POST", "/api/recipes", "application/json", known(recipe(LIMIT + 1)), token);

        assertThat(response.headers().firstValue("Access-Control-Allow-Origin")).contains(ORIGIN);
        assertThat(response.body()).isEqualTo("{\"error\":\"The submitted data is too large.\"}");
    }
}
