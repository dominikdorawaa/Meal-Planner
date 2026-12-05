package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeStep;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.PrintStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

public final class RecipeImportBenchmark {

    static final String DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
    static final double HEROKU_LIMIT_SECONDS = 30;
    static final int MAX_DETAIL_LENGTH = 300;
    static final String SEPARATOR = ";";
    static final String USAGE = """
            Usage: RecipeImportBenchmark --cases <directory> --models <model,model> [--runs 1] [--output benchmark-results]
                   [--language pl] [--timeout-seconds 120] [--max-requests 200]
            Needs OPENROUTER_API_KEY in the environment.""";

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private RecipeImportBenchmark() {
    }

    enum Status { OK, NO_RECIPE, BAD_ANSWER, HTTP_ERROR, TIMEOUT, ERROR }

    record Options(Path cases, List<String> models, int runs, Path output, Locale language, Duration timeout,
                   int maxRequests) {

        static Options parse(String[] args) {
            Map<String, String> values = new LinkedHashMap<>();
            for (int index = 0; index < args.length; index += 2) {
                String key = args[index];
                if (!key.startsWith("--") || index + 1 >= args.length) {
                    throw new IllegalArgumentException("Unexpected argument " + key + "\n" + USAGE);
                }
                values.put(key.substring(2), args[index + 1]);
            }
            List<String> known = List.of("cases", "models", "runs", "output", "language", "timeout-seconds", "max-requests");
            values.keySet().stream().filter(key -> !known.contains(key)).findFirst().ifPresent(key -> {
                throw new IllegalArgumentException("Unknown option --" + key + "\n" + USAGE);
            });
            if (!values.containsKey("cases") || !values.containsKey("models")) {
                throw new IllegalArgumentException("Options --cases and --models are required\n" + USAGE);
            }
            List<String> models = Arrays.stream(values.get("models").split(","))
                    .map(String::trim)
                    .filter(model -> !model.isEmpty())
                    .distinct()
                    .toList();
            if (models.isEmpty()) {
                throw new IllegalArgumentException("Option --models needs at least one model\n" + USAGE);
            }
            return new Options(Path.of(values.get("cases")), models, positive(values, "runs", 1),
                    Path.of(values.getOrDefault("output", "benchmark-results")),
                    Locale.forLanguageTag(values.getOrDefault("language", "pl")),
                    Duration.ofSeconds(positive(values, "timeout-seconds", 120)), positive(values, "max-requests", 200));
        }

        private static int positive(Map<String, String> values, String key, int fallback) {
            String value = values.get(key);
            if (value == null) {
                return fallback;
            }
            try {
                int number = Integer.parseInt(value.trim());
                if (number > 0) {
                    return number;
                }
            } catch (NumberFormatException exception) {
                throw new IllegalArgumentException("Option --" + key + " needs a positive number", exception);
            }
            throw new IllegalArgumentException("Option --" + key + " needs a positive number");
        }
    }

    record Attempt(String model, String caseName, int run, Status status, double seconds, List<ExtractedRecipe> recipes,
                   long promptTokens, long completionTokens, double cost, String provider, String answer, String detail,
                   List<String> problems, boolean checked) {

        Attempt withProblems(List<String> found) {
            return new Attempt(model, caseName, run, status, seconds, recipes, promptTokens, completionTokens, cost,
                    provider, answer, detail, List.copyOf(found), true);
        }

        boolean correct() {
            return checked && problems.isEmpty() && (status == Status.OK || status == Status.NO_RECIPE);
        }

        int ingredients() {
            return recipes.stream().mapToInt(recipe -> recipe.ingredients().size()).sum();
        }

        int steps() {
            return recipes.stream().mapToInt(recipe -> recipe.steps().size()).sum();
        }
    }

    public static void main(String[] args) throws IOException {
        String baseUrl = System.getenv("OPENROUTER_BASE_URL");
        run(Options.parse(args), baseUrl == null || baseUrl.isBlank() ? DEFAULT_BASE_URL : baseUrl,
                System.getenv("OPENROUTER_API_KEY"), System.out);
    }

    static List<Attempt> run(Options options, String baseUrl, String apiKey, PrintStream log) throws IOException {
        if (apiKey == null || apiKey.isBlank()) {
            throw new IllegalArgumentException("Set OPENROUTER_API_KEY before running the benchmark");
        }
        List<BenchmarkCase> cases = BenchmarkCase.load(options.cases());
        List<String> clashing = cases.stream()
                .collect(Collectors.groupingBy(benchmarkCase -> fileName(benchmarkCase.name()), Collectors.counting()))
                .entrySet().stream().filter(entry -> entry.getValue() > 1).map(Map.Entry::getKey).sorted().toList();
        if (!clashing.isEmpty()) {
            throw new IllegalArgumentException("Case folders save to the same report file: " + clashing);
        }
        int requests = cases.size() * options.models().size() * options.runs();
        if (requests > options.maxRequests()) {
            throw new IllegalArgumentException("The benchmark needs " + requests + " requests, more than --max-requests "
                    + options.maxRequests());
        }
        log.printf("Sending %d requests: %d models x %d cases x %d runs%n", requests, options.models().size(),
                cases.size(), options.runs());
        HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
        String prompt = OpenRouterRecipeReader.prompt(options.language());
        String endpoint = baseUrl.replaceAll("/+$", "") + "/chat/completions";
        List<Attempt> attempts = new ArrayList<>();
        for (int run = 1; run <= options.runs(); run++) {
            for (BenchmarkCase benchmarkCase : cases) {
                for (String model : options.models()) {
                    Attempt attempt = check(attempt(client, endpoint, apiKey, options.timeout(), prompt, model,
                            benchmarkCase, run), benchmarkCase);
                    attempts.add(attempt);
                    write(options.output(), attempts, cases);
                    log.printf(Locale.ROOT, "%s | %s | run %d | %s | %.1f s | %d problems%n", model,
                            benchmarkCase.name(), run, attempt.status(), attempt.seconds(), attempt.problems().size());
                }
            }
        }
        String summary = summary(attempts, options.models());
        log.print(summary);
        log.println("Reports saved in " + options.output().toAbsolutePath());
        return attempts;
    }

    private static Attempt attempt(HttpClient client, String endpoint, String apiKey, Duration timeout, String prompt,
                                   String model, BenchmarkCase benchmarkCase, int run) {
        Map<String, Object> body = new LinkedHashMap<>(OpenRouterChat.request(List.of(model), prompt,
                OpenRouterRecipeReader.parts(benchmarkCase.source())));
        body.put("usage", Map.of("include", true));
        HttpRequest request = HttpRequest.newBuilder(URI.create(endpoint))
                .timeout(timeout)
                .header("Authorization", "Bearer " + apiKey)
                .header("Content-Type", "application/json")
                .header("X-Title", "Calendories benchmark")
                .POST(HttpRequest.BodyPublishers.ofString(MAPPER.writeValueAsString(body)))
                .build();
        long start = System.nanoTime();
        try {
            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
            return answer(model, benchmarkCase.name(), run, seconds(start), response.statusCode(), response.body());
        } catch (HttpTimeoutException exception) {
            return failure(model, benchmarkCase.name(), run, Status.TIMEOUT, seconds(start),
                    "No answer within " + timeout.toSeconds() + " s");
        } catch (IOException exception) {
            return failure(model, benchmarkCase.name(), run, Status.ERROR, seconds(start), exception.toString());
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Benchmark interrupted", exception);
        }
    }

    static Attempt check(Attempt attempt, BenchmarkCase benchmarkCase) {
        if (benchmarkCase.expectation() == null
                || attempt.status() != Status.OK && attempt.status() != Status.NO_RECIPE) {
            return attempt;
        }
        return attempt.withProblems(benchmarkCase.expectation().problems(attempt.recipes()));
    }

    static Attempt answer(String model, String caseName, int run, double seconds, int status, String body) {
        if (status != 200) {
            return failure(model, caseName, run, Status.HTTP_ERROR, seconds, "HTTP " + status + ": " + shorten(body));
        }
        JsonNode root;
        try {
            root = MAPPER.readTree(body);
        } catch (JacksonException exception) {
            return failure(model, caseName, run, Status.BAD_ANSWER, seconds, shorten(body));
        }
        JsonNode usage = root.path("usage");
        long promptTokens = usage.path("prompt_tokens").asLong(0);
        long completionTokens = usage.path("completion_tokens").asLong(0);
        double cost = usage.path("cost").asDouble(0);
        String provider = root.path("provider").asString("");
        String content;
        try {
            content = OpenRouterChat.content(body);
        } catch (RecipeReaderException exception) {
            return new Attempt(model, caseName, run, Status.BAD_ANSWER, seconds, List.of(), promptTokens,
                    completionTokens, cost, provider, "", shorten(body), List.of(), false);
        }
        try {
            List<ExtractedRecipe> recipes = ExtractedRecipeParser.parse(content);
            return new Attempt(model, caseName, run, recipes.isEmpty() ? Status.NO_RECIPE : Status.OK, seconds, recipes,
                    promptTokens, completionTokens, cost, provider, content, "", List.of(), false);
        } catch (RecipeReaderException exception) {
            return new Attempt(model, caseName, run, Status.BAD_ANSWER, seconds, List.of(), promptTokens,
                    completionTokens, cost, provider, content, "Answer is not valid recipe JSON", List.of(),
                    false);
        }
    }

    private static Attempt failure(String model, String caseName, int run, Status status, double seconds, String detail) {
        return new Attempt(model, caseName, run, status, seconds, List.of(), 0, 0, 0, "", "", detail, List.of(), false);
    }

    private static double seconds(long start) {
        return (System.nanoTime() - start) / 1_000_000_000.0;
    }

    static String shorten(String text) {
        String flat = text == null ? "" : text.replaceAll("\\s+", " ").strip();
        return flat.length() > MAX_DETAIL_LENGTH ? flat.substring(0, MAX_DETAIL_LENGTH) + "..." : flat;
    }

    static void write(Path output, List<Attempt> attempts, List<BenchmarkCase> cases) throws IOException {
        Files.createDirectories(output.resolve("answers"));
        Files.createDirectories(output.resolve("review"));
        Files.writeString(output.resolve("results.csv"), csv(attempts));
        Files.writeString(output.resolve("summary.md"), summary(attempts, attempts.stream()
                .map(Attempt::model).distinct().toList()));
        for (Attempt attempt : attempts) {
            if (!attempt.answer().isEmpty()) {
                Path answer = output.resolve("answers").resolve(fileName(attempt.model()))
                        .resolve(fileName(attempt.caseName()) + "-run" + attempt.run() + ".txt");
                Files.createDirectories(answer.getParent());
                Files.writeString(answer, attempt.answer());
            }
        }
        for (BenchmarkCase benchmarkCase : cases) {
            Files.writeString(output.resolve("review").resolve(fileName(benchmarkCase.name()) + ".md"),
                    review(benchmarkCase.name(), attempts));
        }
    }

    static String csv(List<Attempt> attempts) {
        StringBuilder csv = new StringBuilder(String.join(SEPARATOR, "model", "case", "run", "status", "seconds", "recipes",
                "ingredients", "steps", "prompt_tokens", "completion_tokens", "cost_usd", "provider", "detail", "problems"))
                .append('\n');
        for (Attempt attempt : attempts) {
            csv.append(String.join(SEPARATOR, cell(attempt.model()), cell(attempt.caseName()), String.valueOf(attempt.run()),
                    attempt.status().name(), String.format(Locale.ROOT, "%.2f", attempt.seconds()),
                    String.valueOf(attempt.recipes().size()), String.valueOf(attempt.ingredients()),
                    String.valueOf(attempt.steps()), String.valueOf(attempt.promptTokens()),
                    String.valueOf(attempt.completionTokens()), String.format(Locale.ROOT, "%.6f", attempt.cost()),
                    cell(attempt.provider()), cell(attempt.detail()), cell(String.join(" | ", attempt.problems()))))
                    .append('\n');
        }
        return csv.toString();
    }

    private static String cell(String value) {
        return value.replace(SEPARATOR, ",").replaceAll("\\s+", " ");
    }

    static String summary(List<Attempt> attempts, List<String> models) {
        StringBuilder summary = new StringBuilder("""
                | Model | Imports | Read | Correct | Average s | Max s | Over 30 s | Cost USD | Cost per import USD |
                |---|---|---|---|---|---|---|---|---|
                """);
        Map<String, List<Attempt>> byModel = attempts.stream()
                .collect(Collectors.groupingBy(Attempt::model, LinkedHashMap::new, Collectors.toList()));
        for (String model : models) {
            List<Attempt> modelAttempts = byModel.getOrDefault(model, List.of());
            if (modelAttempts.isEmpty()) {
                continue;
            }
            long read = modelAttempts.stream().filter(attempt -> attempt.status() == Status.OK).count();
            long correct = modelAttempts.stream().filter(Attempt::correct).count();
            double average = modelAttempts.stream().mapToDouble(Attempt::seconds).average().orElse(0);
            double max = modelAttempts.stream().mapToDouble(Attempt::seconds).max().orElse(0);
            long slow = modelAttempts.stream().filter(attempt -> attempt.seconds() > HEROKU_LIMIT_SECONDS).count();
            double cost = modelAttempts.stream().mapToDouble(Attempt::cost).sum();
            summary.append(String.format(Locale.ROOT, "| %s | %d | %d | %d | %.1f | %.1f | %d | %.4f | %.5f |%n",
                    model, modelAttempts.size(), read, correct, average, max, slow, cost, cost / modelAttempts.size()));
        }
        return summary.toString();
    }

    static String review(String caseName, List<Attempt> attempts) {
        StringBuilder review = new StringBuilder("# ").append(caseName).append("\n");
        for (Attempt attempt : attempts) {
            if (!attempt.caseName().equals(caseName)) {
                continue;
            }
            review.append(String.format(Locale.ROOT, "%n## %s, run %d: %s, %.1f s%n", attempt.model(), attempt.run(),
                    attempt.status(), attempt.seconds()));
            if (!attempt.detail().isEmpty()) {
                review.append("\n").append(attempt.detail()).append("\n");
            }
            if (!attempt.problems().isEmpty()) {
                review.append("\n");
                attempt.problems().forEach(problem -> review.append("- Problem: ").append(problem).append("\n"));
            }
            for (ExtractedRecipe recipe : attempt.recipes()) {
                review.append(String.format(Locale.ROOT, "%n### %s (portions %s, %d min)%n%n", recipe.name(),
                        number(recipe.portions()), recipe.prepTime()));
                for (ExtractedIngredient ingredient : recipe.ingredients()) {
                    review.append("- ").append(ingredient.name()).append(": ").append(number(ingredient.amount()))
                            .append(" ").append(ingredient.unit());
                    if (ingredient.grams() != null) {
                        review.append(" (").append(number(ingredient.grams())).append(" g)");
                    }
                    review.append(", search: ").append(ingredient.search());
                    if (ingredient.section() != null) {
                        review.append(", section: ").append(ingredient.section());
                    }
                    review.append("\n");
                }
                int index = 1;
                for (RecipeStep step : recipe.steps()) {
                    review.append("\n").append(index++).append(". ");
                    if (step.name() != null) {
                        review.append("**").append(step.name()).append("** ");
                    }
                    review.append(step.text().strip()).append("\n");
                }
            }
        }
        return review.toString();
    }

    static String number(double value) {
        return value == Math.rint(value) ? String.valueOf((long) value) : String.valueOf(value);
    }

    static String fileName(String value) {
        return value.replaceAll("[^A-Za-z0-9.-]", "_");
    }
}
