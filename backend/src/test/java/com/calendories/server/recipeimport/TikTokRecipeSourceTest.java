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
import static org.mockito.Mockito.when;

class TikTokRecipeSourceTest {

    private static final URI LINK = URI.create("https://vm.tiktok.com/abc/");
    private static final String VIDEO = "https://www.tiktok.com/@cook/video/123";
    private static final Duration TIME = Duration.ofSeconds(10);

    private final PageFetcher fetcher = mock(PageFetcher.class);
    private final TikTokRecipeSource source = new TikTokRecipeSource(fetcher, JsonMapper.builder().build());

    private void respond(String finalUri, String data) {
        String html = "<html><script id=\"__UNIVERSAL_DATA_FOR_REHYDRATION__\" type=\"application/json\">" + data
                + "</script></html>";
        respondWithPage(finalUri, html);
    }

    private void respondWithPage(String finalUri, String html) {
        when(fetcher.fetch(LINK, TikTokRecipeSource.PAGE_TYPES, WebRecipeSource.MAX_PAGE_BYTES, TIME))
                .thenReturn(new PageFetcher.FetchedPage(URI.create(finalUri), "text/html", StandardCharsets.UTF_8,
                        html.getBytes(StandardCharsets.UTF_8)));
    }

    private static String video(String description) {
        return "{\"__DEFAULT_SCOPE__\": {\"webapp.video-detail\": {\"itemInfo\": {\"itemStruct\": {\"desc\": \""
                + description + "\"}}}}}";
    }

    private void assertProblem(String messageKey) {
        assertThatThrownBy(() -> source.read(LINK, TIME)).isInstanceOf(ImportSourceException.class)
                .extracting("messageKey").isEqualTo(messageKey);
    }

    @Test
    void readsTheDescriptionBehindAShortLinkAndKeepsTheVideoAddressWithoutTracking() {
        respond(VIDEO + "?_r=1&share_id=5", video("Żurek: 500 ml zakwasu \\u0026 2 jajka"));

        ImportSource imported = source.read(LINK, TIME);

        assertThat(imported.text()).endsWith("Description:\nŻurek: 500 ml zakwasu & 2 jajka");
        assertThat(imported.sourceUrl()).isEqualTo(VIDEO);
        assertThat(imported.photo()).isNull();
        assertThat(imported.noRecipeKey()).isEqualTo(VideoDescription.NO_RECIPE_IN_VIDEO);
    }

    @Test
    void reportsVideosWithAnEmptyDescription() {
        respond(VIDEO, video(" "));

        assertProblem(VideoDescription.NO_RECIPE_IN_VIDEO);
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "{broken", ""})
    void asksForAScreenshotWhenThePageDataHasNoVideo(String data) {
        respond(VIDEO, data);

        assertProblem(RecipeLinks.SCREENSHOT_NEEDED);
    }

    @Test
    void asksForAScreenshotWhenThePageHasNoData() {
        respondWithPage("https://www.tiktok.com", "<p>Verify</p>");

        assertProblem(RecipeLinks.SCREENSHOT_NEEDED);
    }

    @Test
    void ignoresPagesOutsideTikTok() {
        respond("https://example.com/video", video("500 ml water"));

        assertProblem(RecipeLinks.SCREENSHOT_NEEDED);
    }

    @Test
    void asksForAScreenshotWhenTikTokBlocksTheRequest() {
        when(fetcher.fetch(LINK, TikTokRecipeSource.PAGE_TYPES, WebRecipeSource.MAX_PAGE_BYTES, TIME))
                .thenThrow(new ImportSourceException(PageFetcher.PAGE_BLOCKED));

        assertProblem(RecipeLinks.SCREENSHOT_NEEDED);
    }

    @Test
    void supportsOnlyTikTokLinks() {
        assertThat(TikTokRecipeSource.supports(LINK)).isTrue();
        assertThat(TikTokRecipeSource.supports(URI.create(VIDEO))).isTrue();
        assertThat(TikTokRecipeSource.supports(URI.create("https://nottiktok.com/"))).isFalse();
    }
}
