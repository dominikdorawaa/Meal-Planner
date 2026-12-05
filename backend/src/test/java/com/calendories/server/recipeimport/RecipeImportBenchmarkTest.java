package com.calendories.server.recipeimport;

import com.calendories.server.recipeimport.RecipeImportBenchmark.Attempt;
import com.calendories.server.recipeimport.RecipeImportBenchmark.Options;
import com.calendories.server.recipeimport.RecipeImportBenchmark.Status;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.io.PrintStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RecipeImportBenchmarkTest {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();
    private static final String RECIPE = "{\"recipes\":[{\"name\":\"Omlet\",\"portions\":2,\"prep_time\":10,"
            + "\"ingredients\":[{\"name\":\"Jajko\",\"search\":\"jajko\",\"amount\":2,\"unit\":\"piece\",\"grams\":110,\"section\":\"Ciasto\"},"
            + "{\"name\":\"Mleko\",\"search\":\"mleko\",\"amount\":0.5,\"unit\":\"cup\",\"section\":\"Polewa\"}],"
            + "\"steps\":[{\"name\":\"Masa\",\"text\":\"Roztrzep jajka.\"},\"Usmaż.\"]}]}";

    private final Map<String, JsonNode> requests = new ConcurrentHashMap<>();
    private HttpServer server;

    @TempDir
    Path directory;

    @AfterEach
    void stopServer() {
        if (server != null) {
            server.stop(0);
        }
    }

    private String startServer() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/chat/completions", exchange -> {
            JsonNode request = MAPPER.readTree(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            String model = request.path("models").path(0).asString();
            requests.put(model, request);
            int status = 200;
            String body = switch (model) {
                case "good/model" -> "{\"provider\":\"Example\",\"usage\":{\"prompt_tokens\":1500,"
                        + "\"completion_tokens\":300,\"cost\":0.00042},\"choices\":[{\"message\":{\"content\":"
                        + MAPPER.writeValueAsString(RECIPE) + "}}]}";
                case "empty/model" -> answer("{\"recipes\":[]}");
                case "broken/model" -> answer("I cannot read this");
                case "silent/model" -> "{\"choices\":[]}";
                case "garbage/model" -> "not json";
                case "slow/model" -> {
                    sleep();
                    yield answer(RECIPE);
                }
                default -> {
                    status = 429;
                    yield "{\"error\":{\"message\":\"Rate limited\"}}";
                }
            };
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, bytes.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(bytes);
            } catch (IOException exception) {
                exchange.close();
            }
        });
        server.setExecutor(Executors.newCachedThreadPool());
        server.start();
        return "http://127.0.0.1:" + server.getAddress().getPort() + "/";
    }

    private static void sleep() {
        try {
            Thread.sleep(2500);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
        }
    }

    private static String answer(String content) {
        return "{\"choices\":[{\"message\":{\"content\":" + MAPPER.writeValueAsString(content) + "}}]}";
    }

    private Path cases() throws IOException {
        Path notes = Files.createDirectories(directory.resolve("cases").resolve("notes 1"));
        Files.writeString(notes.resolve("recipe.txt"), "Omlet z 2 jajek");
        Files.writeString(notes.resolve("expected.json"), """
                {"recipes": [{"ingredients": [{"match": "jajko", "amount": 2, "unit": "piece", "section": "ciasto"}, {"match": "cukier"}]}]}
                """);
        Path photo = Files.createDirectories(directory.resolve("cases").resolve("photo"));
        Files.write(photo.resolve("page.png"), BenchmarkPhotoTest.png(40, 30));
        return directory.resolve("cases");
    }

    private Options options(Path cases, List<String> models, int runs, int timeoutSeconds) {
        return new Options(cases, models, runs, directory.resolve("out"), Locale.forLanguageTag("pl"),
                Duration.ofSeconds(timeoutSeconds), 200);
    }

    @Test
    void comparesModelsAndWritesReports() throws IOException {
        String baseUrl = startServer();
        ByteArrayOutputStream log = new ByteArrayOutputStream();
        List<String> models = List.of("good/model", "empty/model", "broken/model", "silent/model", "garbage/model",
                "limited/model");

        List<Attempt> attempts = RecipeImportBenchmark.run(options(cases(), models, 1, 10), baseUrl, "secret-key",
                new PrintStream(log, true, StandardCharsets.UTF_8));

        assertThat(attempts).hasSize(12);
        assertThat(attempts.subList(0, 6)).extracting(Attempt::status).containsExactly(Status.OK, Status.NO_RECIPE,
                Status.BAD_ANSWER, Status.BAD_ANSWER, Status.BAD_ANSWER, Status.HTTP_ERROR);
        Attempt good = attempts.get(0);
        assertThat(good.caseName()).isEqualTo("notes 1");
        assertThat(good.ingredients()).isEqualTo(2);
        assertThat(good.steps()).isEqualTo(2);
        assertThat(good.promptTokens()).isEqualTo(1500);
        assertThat(good.completionTokens()).isEqualTo(300);
        assertThat(good.cost()).isEqualTo(0.00042);
        assertThat(good.provider()).isEqualTo("Example");
        assertThat(attempts.get(5).detail()).startsWith("HTTP 429: ").contains("Rate limited");
        assertThat(good.problems()).containsExactly("Omlet: missing cukier");
        assertThat(attempts.get(1).problems()).containsExactly("Expected 1 recipes, got 0");
        assertThat(attempts.get(2).problems()).isEmpty();
        assertThat(attempts.get(6).problems()).isEmpty();

        JsonNode request = requests.get("good/model");
        assertThat(request.path("models")).hasSize(1);
        assertThat(request.path("usage").path("include").asBoolean()).isTrue();
        assertThat(request.path("messages").path(0).path("content").asString()).contains("Polish");

        Path out = directory.resolve("out");
        assertThat(Files.readString(out.resolve("results.csv")))
                .startsWith("model;case;run;status;seconds;recipes;ingredients;steps;prompt_tokens;completion_tokens;cost_usd;provider;detail;problems\n")
                .contains("good/model;notes 1;1;OK;")
                .contains(";1;2;2;1500;300;0.000420;Example;;Omlet: missing cukier\n");
        assertThat(Files.readString(out.resolve("summary.md")))
                .contains("| good/model | 2 | 2 | 0 |")
                .contains("| limited/model | 2 | 0 |");
        assertThat(Files.readString(out.resolve("answers").resolve("good_model").resolve("notes_1-run1.txt")))
                .isEqualTo(RECIPE);
        assertThat(Files.readString(out.resolve("answers").resolve("broken_model").resolve("photo-run1.txt")))
                .isEqualTo("I cannot read this");
        assertThat(Files.readString(out.resolve("review").resolve("notes_1.md")))
                .startsWith("# notes 1\n")
                .contains("## good/model, run 1: OK")
                .contains("- Problem: Omlet: missing cukier")
                .contains("### Omlet (portions 2, 10 min)")
                .contains("- Jajko: 2 piece (110 g), search: jajko, section: Ciasto")
                .contains("- Mleko: 0.5 cup, search: mleko, section: Polewa")
                .contains("1. **Masa** Roztrzep jajka.")
                .contains("2. Usmaż.")
                .contains("## limited/model, run 1: HTTP_ERROR");
        assertThat(log.toString(StandardCharsets.UTF_8))
                .contains("Sending 12 requests: 6 models x 2 cases x 1 runs")
                .contains("good/model | notes 1 | run 1 | OK")
                .contains("| 1 problems")
                .contains("| good/model |")
                .contains("Reports saved in");
    }

    @Test
    void marksSlowAndUnreachableModels() throws IOException {
        String baseUrl = startServer();
        PrintStream log = new PrintStream(new ByteArrayOutputStream(), true, StandardCharsets.UTF_8);
        Path cases = cases();
        Files.delete(cases.resolve("photo").resolve("page.png"));
        Files.delete(cases.resolve("photo"));

        List<Attempt> slow = RecipeImportBenchmark.run(options(cases, List.of("slow/model"), 1, 1), baseUrl, "key", log);
        List<Attempt> unreachable = RecipeImportBenchmark.run(options(cases, List.of("any/model"), 2, 5),
                "http://127.0.0.1:1", "key", log);

        assertThat(slow).singleElement().satisfies(attempt -> {
            assertThat(attempt.status()).isEqualTo(Status.TIMEOUT);
            assertThat(attempt.detail()).isEqualTo("No answer within 1 s");
        });
        assertThat(unreachable).hasSize(2).allSatisfy(attempt -> assertThat(attempt.status()).isEqualTo(Status.ERROR));
    }

    @Test
    void refusesToRunWithoutKeyOrOverTheRequestLimit() throws IOException {
        Path cases = cases();
        PrintStream log = new PrintStream(new ByteArrayOutputStream(), true, StandardCharsets.UTF_8);

        assertThatThrownBy(() -> RecipeImportBenchmark.run(options(cases, List.of("a/model"), 1, 5), "http://127.0.0.1:1",
                " ", log)).hasMessageContaining("OPENROUTER_API_KEY");
        assertThatThrownBy(() -> RecipeImportBenchmark.run(options(cases, List.of("a/model"), 1, 5), "http://127.0.0.1:1",
                null, log)).hasMessageContaining("OPENROUTER_API_KEY");
        Options limited = new Options(cases, List.of("a/model", "b/model"), 3, directory.resolve("out"), Locale.ENGLISH,
                Duration.ofSeconds(5), 11);
        assertThatThrownBy(() -> RecipeImportBenchmark.run(limited, "http://127.0.0.1:1", "key", log))
                .hasMessageContaining("needs 12 requests");
    }

    @Test
    void readsOptionsWithDefaults() {
        Options options = Options.parse(new String[]{"--cases", "cases", "--models", " a/model, ,b/model,a/model"});

        assertThat(options.cases()).isEqualTo(Path.of("cases"));
        assertThat(options.models()).containsExactly("a/model", "b/model");
        assertThat(options.runs()).isEqualTo(1);
        assertThat(options.output()).isEqualTo(Path.of("benchmark-results"));
        assertThat(options.language()).isEqualTo(Locale.forLanguageTag("pl"));
        assertThat(options.timeout()).isEqualTo(Duration.ofSeconds(120));
        assertThat(options.maxRequests()).isEqualTo(200);

        Options custom = Options.parse(new String[]{"--cases", "c", "--models", "m", "--runs", "3", "--output", "o",
                "--language", "en", "--timeout-seconds", "60", "--max-requests", "20"});
        assertThat(custom.runs()).isEqualTo(3);
        assertThat(custom.output()).isEqualTo(Path.of("o"));
        assertThat(custom.language()).isEqualTo(Locale.ENGLISH);
        assertThat(custom.timeout()).isEqualTo(Duration.ofSeconds(60));
        assertThat(custom.maxRequests()).isEqualTo(20);
    }

    @Test
    void rejectsWrongOptions() {
        assertThatThrownBy(() -> Options.parse(new String[]{"--cases"})).hasMessageContaining("Unexpected argument --cases");
        assertThatThrownBy(() -> Options.parse(new String[]{"cases", "x"})).hasMessageContaining("Unexpected argument cases");
        assertThatThrownBy(() -> Options.parse(new String[]{"--cases", "c", "--models", "m", "--color", "red"}))
                .hasMessageContaining("Unknown option --color");
        assertThatThrownBy(() -> Options.parse(new String[]{"--cases", "c"})).hasMessageContaining("are required");
        assertThatThrownBy(() -> Options.parse(new String[]{"--cases", "c", "--models", " , "}))
                .hasMessageContaining("at least one model");
        assertThatThrownBy(() -> Options.parse(new String[]{"--cases", "c", "--models", "m", "--runs", "0"}))
                .hasMessageContaining("--runs needs a positive number");
        assertThatThrownBy(() -> Options.parse(new String[]{"--cases", "c", "--models", "m", "--runs", "two"}))
                .hasMessageContaining("--runs needs a positive number");
        assertThatThrownBy(() -> RecipeImportBenchmark.main(new String[0])).hasMessageContaining("Usage");
    }

    @Test
    void countsCheckedNonRecipeAsCorrect() {
        Attempt empty = new Attempt("m", "c", 1, Status.NO_RECIPE, 1, List.of(), 0, 0, 0, "", "{}", "", List.of(), false);

        assertThat(empty.correct()).isFalse();
        assertThat(empty.withProblems(List.of()).correct()).isTrue();
        assertThat(empty.withProblems(List.of("Expected 1 recipes, got 0")).correct()).isFalse();
        Attempt read = new Attempt("m", "c", 1, Status.OK, 1, List.of(), 0, 0, 0, "", "{}", "", List.of(), false);
        assertThat(read.correct()).isFalse();
        assertThat(read.withProblems(List.of()).correct()).isTrue();
    }

    @Test
    void refusesCasesThatWouldShareReportFiles() throws IOException {
        Path cases = cases();
        for (String name : List.of("cake (1)", "cake [1]")) {
            Files.writeString(Files.createDirectories(cases.resolve(name)).resolve("recipe.txt"), "Ciasto");
        }
        PrintStream log = new PrintStream(new ByteArrayOutputStream(), true, StandardCharsets.UTF_8);

        assertThatThrownBy(() -> RecipeImportBenchmark.run(options(cases, List.of("a/model"), 1, 5), "http://127.0.0.1:1",
                "key", log)).hasMessageContaining("cake__1_");
    }

    @Test
    void shortensLongDetailsAndFormatsNumbers() {
        assertThat(RecipeImportBenchmark.shorten(null)).isEmpty();
        assertThat(RecipeImportBenchmark.shorten(" a \n b ")).isEqualTo("a b");
        assertThat(RecipeImportBenchmark.shorten("x".repeat(400))).hasSize(303).endsWith("...");
        assertThat(RecipeImportBenchmark.number(2.0)).isEqualTo("2");
        assertThat(RecipeImportBenchmark.number(0.25)).isEqualTo("0.25");
        assertThat(RecipeImportBenchmark.fileName("example/model:variant")).isEqualTo("example_model_variant");
        assertThat(RecipeImportBenchmark.summary(List.of(), List.of("a/model"))).doesNotContain("a/model");
    }
}
