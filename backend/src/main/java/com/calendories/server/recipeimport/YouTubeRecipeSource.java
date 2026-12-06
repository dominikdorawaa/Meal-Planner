package com.calendories.server.recipeimport;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Slf4j
@Component
public class YouTubeRecipeSource {

    static final String NO_RECIPE_IN_VIDEO = "recipe-import.no-recipe-in-video";
    static final long MAX_RESPONSE_BYTES = 256L * 1024;
    static final Set<String> RESPONSE_TYPES = Set.of("application/json");

    private static final String SHORT_HOST = "youtu.be";
    private static final Set<String> HOSTS = Set.of("youtube.com", SHORT_HOST);
    private static final String API = "https://www.googleapis.com/youtube/v3/videos?part=snippet&id=%s&key=%s";
    private static final String VIDEO_PAGE = "https://www.youtube.com/watch?v=";
    private static final String VIDEO_ID = "([A-Za-z0-9_-]{11})";
    private static final Pattern SHORT_PATH = Pattern.compile("^/" + VIDEO_ID + "/?$");
    private static final Pattern VIDEO_PATH = Pattern.compile("^/(?:shorts|live|embed|v)/" + VIDEO_ID + "/?$");
    private static final Pattern VIDEO_QUERY = Pattern.compile("(?:^|&)v=" + VIDEO_ID + "(?:&|$)");
    private static final List<String> THUMBNAILS = List.of("maxres", "standard", "high", "medium", "default");
    private static final String TEXT = """
            This is the title and description of a cooking video. Return no recipes when the description does not \
            list the ingredients.

            Title: %s

            Description:
            %s""";

    private final PageFetcher fetcher;
    private final JsonMapper mapper;
    private final String apiKey;

    public YouTubeRecipeSource(PageFetcher fetcher, JsonMapper mapper,
                               @Value("${recipe-import.youtube.api-key:}") String apiKey) {
        this.fetcher = fetcher;
        this.mapper = mapper;
        this.apiKey = apiKey.trim();
    }

    static boolean supports(URI link) {
        return RecipeLinks.isOn(link, HOSTS);
    }

    ImportSource read(URI link, Duration timeLeft) {
        String id = videoId(link).orElseThrow(() -> new ImportSourceException(RecipeLinks.ADDRESS_NOT_ALLOWED));
        if (apiKey.isEmpty()) {
            log.warn("YouTube import needs YOUTUBE_API_KEY");
            throw new ImportSourceException(RecipeLinks.SCREENSHOT_NEEDED);
        }
        JsonNode snippet = snippet(id, timeLeft);
        String description = snippet.path("description").asString("").trim();
        if (description.isEmpty()) {
            throw new ImportSourceException(NO_RECIPE_IN_VIDEO);
        }
        return new ImportSource(TEXT.formatted(snippet.path("title").asString(""), description), List.of(),
                VIDEO_PAGE + id, thumbnail(snippet), false, NO_RECIPE_IN_VIDEO);
    }

    static Optional<String> videoId(URI link) {
        String path = Objects.requireNonNullElse(link.getRawPath(), "");
        if (RecipeLinks.isOn(link, Set.of(SHORT_HOST))) {
            return find(SHORT_PATH, path);
        }
        return find(VIDEO_PATH, path)
                .or(() -> find(VIDEO_QUERY, Objects.requireNonNullElse(link.getRawQuery(), "")));
    }

    private static Optional<String> find(Pattern pattern, String text) {
        Matcher matcher = pattern.matcher(text);
        return matcher.find() ? Optional.of(matcher.group(1)) : Optional.empty();
    }

    private JsonNode snippet(String id, Duration timeLeft) {
        URI request = URI.create(API.formatted(id, URLEncoder.encode(apiKey, StandardCharsets.UTF_8)));
        JsonNode video;
        try {
            video = mapper.readTree(fetcher.fetch(request, RESPONSE_TYPES, MAX_RESPONSE_BYTES, timeLeft).body())
                    .path("items").path(0);
        } catch (ImportSourceException exception) {
            log.warn("Could not read a YouTube video description: {}", exception.getMessageKey());
            throw new ImportSourceException(RecipeLinks.SCREENSHOT_NEEDED, exception);
        } catch (JacksonException exception) {
            log.warn("YouTube returned an unreadable answer");
            throw new ImportSourceException(RecipeLinks.SCREENSHOT_NEEDED, exception);
        }
        if (video.isMissingNode()) {
            throw new ImportSourceException(PageFetcher.PAGE_UNREACHABLE);
        }
        return video.path("snippet");
    }

    private static URI thumbnail(JsonNode snippet) {
        return THUMBNAILS.stream()
                .map(size -> snippet.path("thumbnails").path(size).path("url").asString(""))
                .flatMap(url -> RecipeLinks.parse(url).stream())
                .findFirst()
                .orElse(null);
    }
}
