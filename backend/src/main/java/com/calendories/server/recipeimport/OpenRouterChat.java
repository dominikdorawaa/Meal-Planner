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
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

@Slf4j
@Component
public class OpenRouterChat {

    static final String DAILY_LIMIT_MARKER = "free-models-per-day";
    static final int MAX_LOGGED_BODY_LENGTH = 500;
    static final int MAX_MODELS = 3;

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private final RestClient restClient;
    private final String apiKey;
    private final List<String> models;

    public OpenRouterChat(@Value("${recipe-import.openrouter.base-url:https://openrouter.ai/api/v1}") String baseUrl,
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

    public boolean configured() {
        return apiKey != null && !apiKey.isBlank();
    }

    public String complete(String systemPrompt, Object userContent) {
        if (!configured()) {
            throw new RecipeReaderException(RecipeReaderException.Reason.NOT_CONFIGURED, "OpenRouter API key is missing");
        }
        String response;
        try {
            response = restClient.post()
                    .uri("/chat/completions")
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + apiKey)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(MAPPER.writeValueAsString(request(models, systemPrompt, userContent)))
                    .retrieve()
                    .body(String.class);
        } catch (RestClientResponseException exception) {
            throw failure(exception);
        } catch (RestClientException exception) {
            throw new RecipeReaderException(RecipeReaderException.Reason.FAILED, exception);
        }
        return content(response);
    }

    static Map<String, Object> request(List<String> models, String systemPrompt, Object userContent) {
        return Map.of(
                "models", models,
                "temperature", 0,
                "messages", List.of(
                        Map.of("role", "system", "content", systemPrompt),
                        Map.of("role", "user", "content", userContent)));
    }

    static String content(String response) {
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
