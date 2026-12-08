package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeImageType;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OpenRouterRecipeReaderTest {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();
    private static final String ANSWER = "{\"choices\":[{\"message\":{\"content\":"
            + "\"{\\\"recipes\\\":[{\\\"name\\\":\\\"Omlet\\\",\\\"ingredients\\\":[{\\\"name\\\":\\\"Jajko\\\",\\\"amount\\\":2,\\\"unit\\\":\\\"piece\\\"}]}]}\"}}]}";

    private final AtomicReference<String> requestBody = new AtomicReference<>();
    private final AtomicReference<String> authorization = new AtomicReference<>();
    private HttpServer server;

    private OpenRouterRecipeReader reader(int status, String body, String apiKey) {
        try {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        } catch (IOException exception) {
            throw new IllegalStateException(exception);
        }
        server.createContext("/chat/completions", exchange -> {
            requestBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, bytes.length == 0 ? -1 : bytes.length);
            if (bytes.length > 0) {
                try (OutputStream out = exchange.getResponseBody()) {
                    out.write(bytes);
                }
            }
        });
        server.start();
        return new OpenRouterRecipeReader(new OpenRouterChat("http://127.0.0.1:" + server.getAddress().getPort(), apiKey,
                "test/model", List.of(" fallback/one ", "", "test/model", "fallback/two", "fallback/three"),
                Duration.ofSeconds(5)));
    }

    @AfterEach
    void stopServer() {
        if (server != null) {
            server.stop(0);
        }
    }

    @Test
    void sendsTextAndImageAndReadsRecipes() {
        OpenRouterRecipeReader reader = reader(200, ANSWER, "secret-key");

        var recipes = reader.read(new ImportSource("Omlet z 2 jajek",
                        List.of(new ImportSource.Image(new byte[]{1, 2, 3}, RecipeImageType.PNG))),
                Locale.forLanguageTag("pl"));

        assertThat(recipes).singleElement().satisfies(recipe -> assertThat(recipe.name()).isEqualTo("Omlet"));
        assertThat(authorization.get()).isEqualTo("Bearer secret-key");
        JsonNode request = MAPPER.readTree(requestBody.get());
        assertThat(request.path("models").valueStream().map(JsonNode::asString).toList())
                .containsExactly("test/model", "fallback/one", "fallback/two");
        assertThat(request.path("messages").path(0).path("content").asString()).contains("Polish");
        JsonNode parts = request.path("messages").path(1).path("content");
        assertThat(parts.path(0).path("text").asString()).isEqualTo("Omlet z 2 jajek");
        assertThat(parts.path(1).path("image_url").path("url").asString()).isEqualTo("data:image/png;base64,AQID");
    }

    @Test
    void sendsOnlyImageWhenThereIsNoText() {
        OpenRouterRecipeReader reader = reader(200, ANSWER, "secret-key");

        reader.read(new ImportSource("", List.of(new ImportSource.Image(new byte[]{1}, RecipeImageType.JPEG))), Locale.ENGLISH);

        JsonNode parts = MAPPER.readTree(requestBody.get()).path("messages").path(1).path("content");
        assertThat(parts).hasSize(1);
        assertThat(parts.path(0).path("type").asString()).isEqualTo("image_url");
    }

    @Test
    void numbersSeveralImages() {
        OpenRouterRecipeReader reader = reader(200, ANSWER, "secret-key");

        reader.read(new ImportSource(null, List.of(new ImportSource.Image(new byte[]{1}, RecipeImageType.JPEG),
                new ImportSource.Image(new byte[]{2}, RecipeImageType.PNG))), Locale.ENGLISH);

        JsonNode parts = MAPPER.readTree(requestBody.get()).path("messages").path(1).path("content");
        assertThat(parts).hasSize(4);
        assertThat(parts.path(0).path("text").asString()).isEqualTo("Image 1");
        assertThat(parts.path(1).path("image_url").path("url").asString()).isEqualTo("data:image/jpeg;base64,AQ==");
        assertThat(parts.path(2).path("text").asString()).isEqualTo("Image 2");
        assertThat(parts.path(3).path("image_url").path("url").asString()).isEqualTo("data:image/png;base64,Ag==");
    }

    @Test
    void failsWithoutApiKey() {
        OpenRouterRecipeReader reader = new OpenRouterRecipeReader(new OpenRouterChat("http://127.0.0.1:1", " ", "test/model",
                List.of(), Duration.ofSeconds(1)));

        assertReason(() -> reader.read(new ImportSource("text", null), Locale.ENGLISH),
                RecipeReaderException.Reason.NOT_CONFIGURED);
        OpenRouterRecipeReader nullKey = new OpenRouterRecipeReader(new OpenRouterChat("http://127.0.0.1:1", null, "test/model",
                List.of(), Duration.ofSeconds(1)));
        assertReason(() -> nullKey.read(new ImportSource("text", null), Locale.ENGLISH),
                RecipeReaderException.Reason.NOT_CONFIGURED);
    }

    @Test
    void recognisesDailyFreeLimit() {
        OpenRouterRecipeReader reader = reader(429, "{\"error\":{\"message\":\"Rate limit exceeded: free-models-per-day\"}}", "key");

        assertReason(() -> reader.read(new ImportSource("text", null), Locale.ENGLISH),
                RecipeReaderException.Reason.DAILY_LIMIT);
    }

    @Test
    void treatsMissingCreditsAsDailyLimit() {
        OpenRouterRecipeReader reader = reader(402, "{\"error\":{\"message\":\"Insufficient credits\"}}", "key");

        assertReason(() -> reader.read(new ImportSource("text", null), Locale.ENGLISH),
                RecipeReaderException.Reason.DAILY_LIMIT);
    }

    @Test
    void stopsWaitingWhenTheGivenTimeRunsOut() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/chat/completions", exchange -> {
            try {
                Thread.sleep(1500);
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
            }
            byte[] bytes = ANSWER.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, bytes.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(bytes);
            } catch (IOException exception) {
                exchange.close();
            }
        });
        server.setExecutor(Executors.newCachedThreadPool());
        server.start();
        OpenRouterChat chat = new OpenRouterChat("http://127.0.0.1:" + server.getAddress().getPort(), "key",
                "test/model", List.of(), Duration.ofSeconds(5));

        long start = System.nanoTime();
        assertReason(() -> chat.complete("prompt", "text", Duration.ofMillis(300)), RecipeReaderException.Reason.FAILED);
        assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofMillis(1400));
        assertThat(chat.complete("prompt", "text", Duration.ofSeconds(30))).contains("Omlet");
        assertReason(() -> chat.complete("prompt", "text", Duration.ZERO), RecipeReaderException.Reason.FAILED);
    }

    @Test
    void asksToConvertAmericanCups() {
        assertThat(OpenRouterRecipeReader.PROMPT).contains("American").contains("szklanka");
    }

    @Test
    void asksForIngredientSectionsOnlyWhenTheSourceHasThem() {
        assertThat(OpenRouterRecipeReader.PROMPT).contains("\"section\"").contains("group ingredients yourself");
    }

    @Test
    void asksForOtherFoodsTheSourceAllows() {
        assertThat(OpenRouterRecipeReader.PROMPT).contains("\"alternatives\"").contains("rice or");
    }

    @Test
    void treatsLongErrorBodyAsFailureWithoutLoggingItWhole() {
        OpenRouterRecipeReader reader = reader(500, "x".repeat(OpenRouterChat.MAX_LOGGED_BODY_LENGTH * 2), "key");

        assertReason(() -> reader.read(new ImportSource("text", null), Locale.ENGLISH),
                RecipeReaderException.Reason.FAILED);
    }

    @Test
    void treatsOtherRateLimitsAsBusy() {
        OpenRouterRecipeReader reader = reader(429, "{\"error\":{\"message\":\"Provider is overloaded\"}}", "key");

        assertReason(() -> reader.read(new ImportSource("text", null), Locale.ENGLISH),
                RecipeReaderException.Reason.BUSY);
    }

    @Test
    void treatsUnavailableProviderAsBusy() {
        OpenRouterRecipeReader reader = reader(503, "{}", "key");

        assertReason(() -> reader.read(new ImportSource("text", null), Locale.ENGLISH),
                RecipeReaderException.Reason.BUSY);
    }

    @Test
    void treatsBadGatewayAsBusy() {
        OpenRouterRecipeReader reader = reader(502, "{}", "key");

        assertReason(() -> reader.read(new ImportSource("text", null), Locale.ENGLISH),
                RecipeReaderException.Reason.BUSY);
    }

    @Test
    void treatsOtherErrorsAsFailure() {
        OpenRouterRecipeReader reader = reader(400, "{}", "key");

        assertReason(() -> reader.read(new ImportSource("text", null), Locale.ENGLISH),
                RecipeReaderException.Reason.FAILED);
    }

    @Test
    void failsWhenAnswerHasNoContent() {
        OpenRouterRecipeReader reader = reader(200, "{\"choices\":[]}", "key");

        assertReason(() -> reader.read(new ImportSource("text", null), Locale.ENGLISH),
                RecipeReaderException.Reason.FAILED);
    }

    @Test
    void failsWhenAnswerIsNotJson() {
        OpenRouterRecipeReader reader = reader(200, "not json", "key");

        assertReason(() -> reader.read(new ImportSource("text", null), Locale.ENGLISH),
                RecipeReaderException.Reason.FAILED);
    }

    @Test
    void failsWhenAnswerIsEmpty() {
        OpenRouterRecipeReader reader = reader(200, "", "key");

        assertReason(() -> reader.read(new ImportSource("text", null), Locale.ENGLISH),
                RecipeReaderException.Reason.FAILED);
    }

    @Test
    void failsWhenServerCannotBeReached() {
        OpenRouterRecipeReader reader = new OpenRouterRecipeReader(new OpenRouterChat("http://127.0.0.1:1", "key", "test/model",
                List.of(), Duration.ofSeconds(1)));

        assertReason(() -> reader.read(new ImportSource("text", null), Locale.ENGLISH),
                RecipeReaderException.Reason.FAILED);
    }

    @Test
    void failsWhenTheConnectionBreaksDuringTheUpload() throws Exception {
        try (ServerSocket socket = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
            Thread.ofVirtual().start(() -> {
                try (Socket connection = socket.accept()) {
                    connection.setSoLinger(true, 0);
                    connection.getInputStream().readNBytes(1000);
                } catch (IOException exception) {
                    throw new UncheckedIOException(exception);
                }
            });
            OpenRouterRecipeReader reader = new OpenRouterRecipeReader(new OpenRouterChat(
                    "http://127.0.0.1:" + socket.getLocalPort(), "key", "test/model", List.of(), Duration.ofSeconds(5)));
            ImportSource source = new ImportSource("text",
                    List.of(new ImportSource.Image(new byte[20 * 1024 * 1024], RecipeImageType.JPEG)));

            assertReason(() -> reader.read(source, Locale.ENGLISH), RecipeReaderException.Reason.FAILED);
        }
    }

    private static void assertReason(Runnable call, RecipeReaderException.Reason reason) {
        assertThatThrownBy(call::run)
                .isInstanceOfSatisfying(RecipeReaderException.class,
                        exception -> assertThat(exception.reason()).isEqualTo(reason));
    }
}
