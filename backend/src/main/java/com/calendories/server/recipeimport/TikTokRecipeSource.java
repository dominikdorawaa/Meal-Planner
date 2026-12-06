package com.calendories.server.recipeimport;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Element;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Set;

@Slf4j
@Component
@RequiredArgsConstructor
public class TikTokRecipeSource {

    static final Set<String> PAGE_TYPES = Set.of("text/html");

    private static final Set<String> HOSTS = Set.of("tiktok.com");
    private static final String PAGE_DATA = "__UNIVERSAL_DATA_FOR_REHYDRATION__";

    private final PageFetcher fetcher;
    private final JsonMapper mapper;

    static boolean supports(URI link) {
        return RecipeLinks.isOn(link, HOSTS);
    }

    ImportSource read(URI link, Duration timeLeft) {
        PageFetcher.FetchedPage page = fetch(link, timeLeft);
        JsonNode description = supports(page.uri()) ? description(page.body()) : mapper.missingNode();
        if (!description.isString()) {
            log.warn("No video description on a TikTok page");
            throw new ImportSourceException(RecipeLinks.SCREENSHOT_NEEDED);
        }
        return VideoDescription.source("", description.asString(), page.uri().resolve(page.uri().getRawPath()).toString(),
                null);
    }

    private PageFetcher.FetchedPage fetch(URI link, Duration timeLeft) {
        try {
            return fetcher.fetch(link, PAGE_TYPES, WebRecipeSource.MAX_PAGE_BYTES, timeLeft);
        } catch (ImportSourceException exception) {
            log.warn("Could not open a TikTok page: {}", exception.getMessageKey());
            throw new ImportSourceException(RecipeLinks.SCREENSHOT_NEEDED, exception);
        }
    }

    private JsonNode description(byte[] body) {
        Element data = Jsoup.parse(new String(body, StandardCharsets.UTF_8)).getElementById(PAGE_DATA);
        if (data == null) {
            return mapper.missingNode();
        }
        try {
            return mapper.readTree(data.data()).path("__DEFAULT_SCOPE__").path("webapp.video-detail")
                    .path("itemInfo").path("itemStruct").path("desc");
        } catch (JacksonException exception) {
            return mapper.missingNode();
        }
    }
}
