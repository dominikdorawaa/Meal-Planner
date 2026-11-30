package com.calendories.server.recipeimport;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.stream.Stream;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Slf4j
@Component
public class OpenRouterRecipeReader implements RecipeReader {

    static final String DAILY_LIMIT_MARKER = "free-models-per-day";
    static final int MAX_LOGGED_BODY_LENGTH = 500;
    static final int MAX_MODELS = 3;

    static final String PROMPT = """
            You read cooking recipes from screenshots, photos and pasted text and return them as JSON.
            Answer with one JSON object and nothing else, in this shape:
            {"recipes": [{"name": "", "portions": 1, "prep_time": 0, "dish_photo": 0,
              "ingredients": [{"name": "", "search": "", "amount": 0, "unit": "", "grams": 0}],
              "steps": [{"name": "", "text": ""}]}]}
            Rules:
            - Write every name, ingredient and step in %s, translating when the source uses another language.
            - "unit" is one of: g, ml, piece, tbsp, tsp, cup, pinch, clove, slice. Convert ounces, pounds, American
              cups and other units to g or ml. Use "cup" only for a Polish glass of 250 ml ("szklanka"), and keep
              spoons, pinches, cloves, slices and pieces as they are.
            - "grams" is your estimate of the ingredient weight in grams, or millilitres for liquids.
            - "search" is a short generic product name in %s to look up in a food database, without brands,
              amounts or preparation, for example "olive oil" for "2 tbsp of extra virgin olive oil".
            - "portions" is the number of servings, "prep_time" the total time in minutes, 0 when unknown.
            - Each step is one instruction. Use "name" only when the source gives the step a title.
            - Images are numbered from 1 in the order they are sent. Several images can show parts of one recipe.
            - "dish_photo" is the number of the image that mainly shows the prepared dish, not text, a screen or
              a person, or 0 when there is no such image.
            - Ignore calories and nutrition values from the source.
            - When the source contains several recipes, return each of them.
            - When there is no recipe or it cannot be read, return {"recipes": []}.
            """;

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private final RestClient restClient;
    private final String apiKey;
    private final List<String> models;

    public OpenRouterRecipeReader(@Value("${recipe-import.openrouter.base-url:https://openrouter.ai/api/v1}") String baseUrl,
                                  @Value("${recipe-import.openrouter.api-key:}") String apiKey,
                                  @Value("${recipe-import.openrouter.model:google/gemma-4-31b-it:free}") String model,
                                  @Value("${recipe-import.openrouter.fallback-models:}") List<String> fallbackModels,
                                  @Value("${recipe-import.openrouter.timeout:45s}") Duration timeout) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofSeconds(10));
        requestFactory.setReadTimeout(timeout);
        this.restClient = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .defaultHeader("X-Title", "Calendories")
                .build();
        this.apiKey = apiKey;
        this.models = Stream.concat(Stream.of(model), fallbackModels.stream())
                .map(String::trim)
                .filter(name -> !name.isEmpty())
                .distinct()
                .limit(MAX_MODELS)
                .toList();
    }

    @Override
    public List<ExtractedRecipe> read(ImportSource source, Locale language) {
        if (apiKey == null || apiKey.isBlank()) {
            throw new RecipeReaderException(RecipeReaderException.Reason.NOT_CONFIGURED, "OpenRouter API key is missing");
        }
        String response;
        try {
            response = restClient.post()
                    .uri("/chat/completions")
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + apiKey)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(MAPPER.writeValueAsString(request(source, language)))
                    .retrieve()
                    .body(String.class);
        } catch (RestClientResponseException exception) {
            throw failure(exception);
        } catch (RestClientException exception) {
            throw new RecipeReaderException(RecipeReaderException.Reason.FAILED, exception);
        }
        return ExtractedRecipeParser.parse(content(response));
    }

    private Map<String, Object> request(ImportSource source, Locale language) {
        String languageName = language.getDisplayLanguage(Locale.ENGLISH);
        List<Map<String, Object>> parts = new ArrayList<>();
        if (source.text() != null && !source.text().isBlank()) {
            parts.add(Map.of("type", "text", "text", source.text()));
        }
        for (int index = 0; index < source.images().size(); index++) {
            ImportSource.Image image = source.images().get(index);
            String data = "data:" + image.type().contentType() + ";base64," + Base64.getEncoder().encodeToString(image.content());
            if (source.images().size() > 1) {
                parts.add(Map.of("type", "text", "text", "Image " + (index + 1)));
            }
            parts.add(Map.of("type", "image_url", "image_url", Map.of("url", data)));
        }
        return Map.of(
                "models", models,
                "temperature", 0,
                "messages", List.of(
                        Map.of("role", "system", "content", PROMPT.formatted(languageName, languageName)),
                        Map.of("role", "user", "content", parts)));
    }

    private static String content(String response) {
        try {
            JsonNode root = response == null ? null : MAPPER.readTree(response);
            JsonNode content = root == null ? null : root.path("choices").path(0).path("message").path("content");
            if (content == null || !content.isString()) {
                throw new RecipeReaderException(RecipeReaderException.Reason.FAILED, "OpenRouter answer has no content");
            }
            return content.asString();
        } catch (JacksonException exception) {
            throw new RecipeReaderException(RecipeReaderException.Reason.FAILED, exception);
        }
    }

    private static RecipeReaderException failure(RestClientResponseException exception) {
        int status = exception.getStatusCode().value();
        String body = exception.getResponseBodyAsString();
        log.warn("OpenRouter request failed with status {}: {}", status,
                body.length() > MAX_LOGGED_BODY_LENGTH ? body.substring(0, MAX_LOGGED_BODY_LENGTH) : body);
        if (status == 429 && body.contains(DAILY_LIMIT_MARKER)) {
            return new RecipeReaderException(RecipeReaderException.Reason.DAILY_LIMIT, exception);
        }
        if (status == 429 || status == 502 || status == 503) {
            return new RecipeReaderException(RecipeReaderException.Reason.BUSY, exception);
        }
        return new RecipeReaderException(RecipeReaderException.Reason.FAILED, exception);
    }
}
