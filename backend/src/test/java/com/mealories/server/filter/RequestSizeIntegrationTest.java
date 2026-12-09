package com.mealories.server.filter;

import com.mealories.server.TestcontainersConfiguration;
import com.mealories.server.auth.JwtService;
import com.mealories.server.user.User;
import com.mealories.server.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;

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

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"jwt.secret=test-only-jwt-secret-that-is-long-enough-for-hs256-signing", "auth.password-sign-in=true"})
@Import(TestcontainersConfiguration.class)
class RequestSizeIntegrationTest {

    private static final int ANONYMOUS_LIMIT = 16 * 1024;
    private static final int LIMIT = 256 * 1024;
    private static final String ORIGIN = "http://localhost:5173";

    @Autowired
    private JwtService jwtService;

    @Autowired
    private UserRepository userRepository;

    @LocalServerPort
    private int port;

    private String token;

    @BeforeEach
    void signIn() {
        User user = new User();
        user.setEmail("request-size-" + UUID.randomUUID() + "@example.com");
        user.setPasswordHash("hash");
        user = userRepository.save(user);
        token = jwtService.generateToken(user.getId(), user.getEmail());
    }

    private static byte[] login(int size) {
        return padded("{\"email\":\"nobody@example.com\",\"password\":\"", size);
    }

    private static byte[] recipe(int size) {
        return padded("{\"name\":\"Soup\",\"portions\":1,\"steps\":[{\"text\":\"", size);
    }

    private static byte[] padded(String start, int size) {
        String end = start.contains("steps") ? "\"}]}" : "\"}";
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

    private int logIn(BodyPublisher body) throws Exception {
        return send("POST", "/api/auth/login", "application/json", body, null).statusCode();
    }

    private int saveRecipe(BodyPublisher body) throws Exception {
        return send("POST", "/api/recipes", "application/json", body, token).statusCode();
    }

    @Test
    void acceptsRequestsUpToTheLimit() throws Exception {
        assertThat(logIn(known(login(ANONYMOUS_LIMIT)))).isEqualTo(401);
        assertThat(logIn(chunked(login(ANONYMOUS_LIMIT)))).isEqualTo(401);
        assertThat(saveRecipe(known(recipe(LIMIT)))).isEqualTo(200);
        assertThat(saveRecipe(chunked(recipe(LIMIT)))).isEqualTo(200);
    }

    @Test
    void rejectsLargerRequests() throws Exception {
        assertThat(logIn(known(login(ANONYMOUS_LIMIT + 1)))).isEqualTo(413);
        assertThat(logIn(chunked(login(ANONYMOUS_LIMIT + 1)))).isEqualTo(413);
        assertThat(saveRecipe(known(recipe(LIMIT + 1)))).isEqualTo(413);
        assertThat(saveRecipe(chunked(recipe(LIMIT + 1)))).isEqualTo(413);
    }

    @Test
    void rejectsLargeFormsBeforeTheyAreParsed() throws Exception {
        byte[] form = new byte[LIMIT + 1];

        assertThat(send("PUT", "/api/auth/login", "application/x-www-form-urlencoded", chunked(form), token).statusCode())
                .isEqualTo(413);
    }

    @Test
    void letsTheAppReadTheReason() throws Exception {
        HttpResponse<String> response = send("POST", "/api/recipes", "application/json", known(recipe(LIMIT + 1)), token);

        assertThat(response.headers().firstValue("Access-Control-Allow-Origin")).contains(ORIGIN);
        assertThat(response.body()).isEqualTo("{\"error\":\"The submitted data is too large.\"}");
    }
}
