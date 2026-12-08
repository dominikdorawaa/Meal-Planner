package com.calendories.server.recipeimport;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.StreamUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.OutputStream;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.Stream;

@Slf4j
@Component
public class OpenRouterChat {

    static final String DAILY_LIMIT_MARKER = "free-models-per-day";
    static final int MAX_LOGGED_BODY_LENGTH = 500;
    static final int MAX_MODELS = 3;
    static final int NO_CREDITS_STATUS = 402;
    static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(10);

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private final RestClient restClient;
    private final String baseUrl;
    private final Duration timeout;
    private final String apiKey;
    private final List<String> models;

    public OpenRouterChat(@Value("${recipe-import.openrouter.base-url:https://openrouter.ai/api/v1}") String baseUrl,
                          @Value("${recipe-import.openrouter.api-key:}") String apiKey,
                          @Value("${recipe-import.openrouter.model:anthropic/claude-haiku-5.5}") String model,
                          @Value("${recipe-import.openrouter.fallback-models:}") List<String> fallbackModels,
                          @Value("${recipe-import.openrouter.timeout:20s}") Duration timeout) {
        this.baseUrl = baseUrl;
        this.timeout = timeout;
        this.restClient = client(baseUrl, timeout);
        this.apiKey = apiKey;
        this.models = Stream.concat(Stream.of(model), fallbackModels.stream())
                .map(String::trim)
                .filter(name -> !name.isEmpty())
                .distinct()
                .limit(MAX_MODELS)
                .toList();
    }

    private static RestClient client(String baseUrl, Duration timeout) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(CONNECT_TIMEOUT);
        requestFactory.setReadTimeout(timeout);
        return RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .defaultHeader("X-Title", "Calendories")
                .build();
    }

    public boolean configured() {
        return apiKey != null && !apiKey.isBlank();
    }

    public String complete(String systemPrompt, Object userContent) {
        return complete(systemPrompt, userContent, null);
    }

    public String complete(String systemPrompt, Object userContent, Duration timeLeft) {
        if (!configured()) {
            throw new RecipeReaderException(RecipeReaderException.Reason.NOT_CONFIGURED, "OpenRouter API key is missing");
        }
        if (timeLeft != null && !timeLeft.isPositive()) {
            throw new RecipeReaderException(RecipeReaderException.Reason.FAILED, "No time left for OpenRouter");
        }
        RestClient client = timeLeft == null || timeLeft.compareTo(timeout) >= 0 ? restClient : client(baseUrl, timeLeft);
        Map<String, Object> request = request(models, systemPrompt, userContent);
        String response;
        try {
            response = client.post()
                    .uri("/chat/completions")
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + apiKey)
                    .contentType(MediaType.APPLICATION_JSON)
                    .contentLength(size(request))
                    .body(output -> MAPPER.writeValue(StreamUtils.nonClosing(output), request))
                    .retrieve()
                    .body(String.class);
        } catch (RestClientResponseException exception) {
            throw failure(exception);
        } catch (RestClientException | JacksonException exception) {
            throw new RecipeReaderException(RecipeReaderException.Reason.FAILED, exception);
        }
        return content(response);
    }

    private static long size(Map<String, Object> request) {
        AtomicLong size = new AtomicLong();
        MAPPER.writeValue(new OutputStream() {
            @Override
            public void write(int value) {
                size.incrementAndGet();
            }

            @Override
            public void write(byte[] content, int offset, int length) {
                size.addAndGet(length);
            }
        }, request);
        return size.get();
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
        if (status == NO_CREDITS_STATUS || status == 429 && body.contains(DAILY_LIMIT_MARKER)) {
            return new RecipeReaderException(RecipeReaderException.Reason.DAILY_LIMIT, exception);
        }
        if (status == 429 || status == 502 || status == 503) {
            return new RecipeReaderException(RecipeReaderException.Reason.BUSY, exception);
        }
        return new RecipeReaderException(RecipeReaderException.Reason.FAILED, exception);
    }
}
