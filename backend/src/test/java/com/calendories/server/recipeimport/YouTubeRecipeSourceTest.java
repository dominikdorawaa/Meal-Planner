package com.calendories.server.recipeimport;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class YouTubeRecipeSourceTest {

    private static final String ID = "aB3-_fGhIjK";
    private static final URI LINK = URI.create("https://youtu.be/" + ID + "?si=tracking");
    private static final URI REQUEST = URI.create(
            "https://www.googleapis.com/youtube/v3/videos?part=snippet&id=" + ID + "&key=example-key");
    private static final Duration TIME = Duration.ofSeconds(10);

    private final PageFetcher fetcher = mock(PageFetcher.class);
    private final YouTubeRecipeSource source = source(" example-key ");

    private YouTubeRecipeSource source(String apiKey) {
        return new YouTubeRecipeSource(fetcher, JsonMapper.builder().build(), apiKey);
    }

    private void respond(String json) {
        when(fetcher.fetch(REQUEST, YouTubeRecipeSource.RESPONSE_TYPES, YouTubeRecipeSource.MAX_RESPONSE_BYTES, TIME))
                .thenReturn(new PageFetcher.FetchedPage(REQUEST, "application/json", StandardCharsets.UTF_8,
                        json.getBytes(StandardCharsets.UTF_8)));
    }

    private void assertProblem(YouTubeRecipeSource tested, URI link, String messageKey) {
        assertThatThrownBy(() -> tested.read(link, TIME)).isInstanceOf(ImportSourceException.class)
                .extracting("messageKey").isEqualTo(messageKey);
    }

    @Test
    void readsTheDescriptionAndTheLargestThumbnail() {
        respond("""
                {"items": [{"snippet": {"title": "Żurek 100%", "description": "500 ml zakwasu", "thumbnails": {
                  "default": {"url": "https://i.ytimg.com/vi/a/default.jpg"},
                  "high": {"url": "https://i.ytimg.com/vi/a/hqdefault.jpg"}}}}]}""");

        ImportSource imported = source.read(LINK, TIME);

        assertThat(imported.text()).contains("Return no recipes when the description does not list the ingredients.")
                .endsWith("Title: Żurek 100%\n\nDescription:\n500 ml zakwasu");
        assertThat(imported.sourceUrl()).isEqualTo("https://www.youtube.com/watch?v=" + ID);
        assertThat(imported.photo()).isEqualTo(URI.create("https://i.ytimg.com/vi/a/hqdefault.jpg"));
        assertThat(imported.noRecipeKey()).isEqualTo(YouTubeRecipeSource.NO_RECIPE_IN_VIDEO);
    }

    @Test
    void readsVideosWithoutAThumbnail() {
        respond("{\"items\": [{\"snippet\": {\"title\": \"Soup\", \"description\": \"1 l water\"}}]}");

        assertThat(source.read(LINK, TIME).photo()).isNull();
    }

    @Test
    void asksForAScreenshotWhenTheDescriptionIsEmpty() {
        respond("{\"items\": [{\"snippet\": {\"title\": \"Soup\", \"description\": \" \"}}]}");

        assertProblem(source, LINK, YouTubeRecipeSource.NO_RECIPE_IN_VIDEO);
    }

    @Test
    void reportsVideosThatDoNotExist() {
        respond("{\"items\": []}");

        assertProblem(source, LINK, PageFetcher.PAGE_UNREACHABLE);
    }

    @Test
    void asksForAScreenshotWhenYouTubeRefusesOrAnswersWithBrokenJson() {
        respond("{broken");
        assertProblem(source, LINK, RecipeLinks.SCREENSHOT_NEEDED);

        when(fetcher.fetch(REQUEST, YouTubeRecipeSource.RESPONSE_TYPES, YouTubeRecipeSource.MAX_RESPONSE_BYTES, TIME))
                .thenThrow(new ImportSourceException(PageFetcher.PAGE_BLOCKED));
        assertProblem(source, LINK, RecipeLinks.SCREENSHOT_NEEDED);
    }

    @Test
    void asksForAScreenshotWithoutAnApiKey() {
        assertProblem(source(""), LINK, RecipeLinks.SCREENSHOT_NEEDED);
        verifyNoInteractions(fetcher);
    }

    @ParameterizedTest
    @ValueSource(strings = {"https://youtu.be/" + ID, "https://youtu.be/" + ID + "/?t=5",
            "https://www.youtube.com/watch?v=" + ID, "https://m.youtube.com/watch?app=desktop&v=" + ID + "&t=5",
            "https://youtube.com/shorts/" + ID + "?feature=share", "https://YouTube.com./live/" + ID,
            "https://www.youtube.com/embed/" + ID})
    void findsTheVideoInEveryLinkForm(String link) {
        assertThat(YouTubeRecipeSource.supports(URI.create(link))).isTrue();
        assertThat(YouTubeRecipeSource.videoId(URI.create(link))).contains(ID);
    }

    @ParameterizedTest
    @ValueSource(strings = {"https://www.youtube.com/@cook", "https://www.youtube.com/playlist?list=" + ID,
            "https://youtu.be/", "https://youtube.com", "https://www.youtube.com/watch?v=short"})
    void rejectsYouTubeLinksWithoutAVideo(String link) {
        assertProblem(source, URI.create(link), RecipeLinks.ADDRESS_NOT_ALLOWED);
        verifyNoInteractions(fetcher);
    }

    @Test
    void leavesOtherSitesAlone() {
        assertThat(YouTubeRecipeSource.supports(URI.create("https://youtube.com.example.org/watch?v=" + ID))).isFalse();
    }
}
