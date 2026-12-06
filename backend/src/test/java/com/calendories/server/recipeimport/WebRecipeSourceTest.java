package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeImageType;
import org.junit.jupiter.api.Test;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class WebRecipeSourceTest {

    private static final URI LINK = URI.create("https://aniagotuje.pl/przepis/zurek");
    private static final URI PHOTO = URI.create("https://cdn.example.com/zurek.png");
    private static final Duration TIME = Duration.ofSeconds(10);
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n', 0, 0};

    private final PageFetcher fetcher = mock(PageFetcher.class);
    private final PdfRecipeSource pdfSource = mock(PdfRecipeSource.class);
    private final YouTubeRecipeSource youTubeSource = mock(YouTubeRecipeSource.class);
    private final TikTokRecipeSource tikTokSource = mock(TikTokRecipeSource.class);
    private final WebRecipeSource source = new WebRecipeSource(fetcher, pdfSource, youTubeSource, tikTokSource);

    private void page(String html) {
        respond("text/html", html.getBytes(StandardCharsets.UTF_8));
    }

    private void respond(String mediaType, byte[] body) {
        when(fetcher.fetch(LINK, WebRecipeSource.LINK_TYPES, PdfRecipeSource.MAX_PDF_BYTES, TIME))
                .thenReturn(new PageFetcher.FetchedPage(LINK, mediaType, StandardCharsets.UTF_8, body));
    }

    @Test
    void readsYouTubeLinksFromTheVideoDescription() {
        URI video = URI.create("https://youtu.be/abcdefghijk");
        ImportSource fromVideo = new ImportSource("Pancakes", List.of());
        when(youTubeSource.read(video, TIME)).thenReturn(fromVideo);

        assertThat(source.read(video, TIME)).isSameAs(fromVideo);
        verifyNoInteractions(fetcher);
    }

    @Test
    void readsTikTokLinksFromTheVideoDescription() {
        URI video = URI.create("https://vm.tiktok.com/abc/");
        ImportSource fromVideo = new ImportSource("Pancakes", List.of());
        when(tikTokSource.read(video, TIME)).thenReturn(fromVideo);

        assertThat(source.read(video, TIME)).isSameAs(fromVideo);
        verifyNoInteractions(fetcher);
    }

    @Test
    void readsLinkedPdfFilesAsPdf() {
        byte[] pdf = "%PDF-1.7".getBytes(StandardCharsets.US_ASCII);
        ImportSource fromPdf = new ImportSource("Pancakes", List.of(), LINK.toString(), null, true);
        respond(WebRecipeSource.PDF_TYPE, pdf);
        when(pdfSource.read(eq(pdf), eq(LINK.toString()), any())).thenReturn(fromPdf);

        assertThat(source.read(LINK, TIME)).isSameAs(fromPdf);
    }

    @Test
    void rejectsPagesOverThePageLimitEvenThoughPdfFilesMayBeLarger() {
        respond("text/html", new byte[(int) WebRecipeSource.MAX_PAGE_BYTES + 1]);

        assertThatThrownBy(() -> source.read(LINK, TIME)).isInstanceOf(ImportSourceException.class)
                .extracting("messageKey").isEqualTo(PageFetcher.PAGE_TOO_LARGE);
    }

    @Test
    void turnsAPageIntoAnImportSourceWithTheLinkAndPhoto() {
        page("<script type=\"application/ld+json\">{\"@type\": \"Recipe\", \"name\": \"Żurek\","
                + " \"recipeIngredient\": [\"zakwas\"], \"image\": \"" + PHOTO + "\"}</script>");

        ImportSource imported = source.read(LINK, TIME);

        assertThat(imported.text()).isEqualTo("Name: Żurek\n\nIngredients:\n- zakwas");
        assertThat(imported.images()).isEmpty();
        assertThat(imported.sourceUrl()).isEqualTo(LINK.toString());
        assertThat(imported.photo()).isEqualTo(PHOTO);
    }

    @Test
    void reportsPagesWithoutARecipe() {
        page("<p>Pusto</p>");

        assertThatThrownBy(() -> source.read(LINK, TIME)).isInstanceOf(ImportSourceException.class)
                .extracting("messageKey").isEqualTo(WebRecipeSource.NO_RECIPE_ON_PAGE);
    }

    @Test
    void downloadsThePhotoAndChecksItsType() {
        when(fetcher.fetch(eq(PHOTO), eq(WebRecipeSource.IMAGE_TYPES), anyLong(), any()))
                .thenReturn(new PageFetcher.FetchedPage(PHOTO, "image/png", null, PNG));

        Optional<ImportSource.Image> photo = source.photo(PHOTO, TIME);

        assertThat(photo).isPresent();
        assertThat(photo.get().type()).isEqualTo(RecipeImageType.PNG);
        assertThat(photo.get().content()).isEqualTo(PNG);
    }

    @Test
    void skipsPhotosThatCannotBeDownloadedOrRead() {
        URI broken = URI.create("https://cdn.example.com/broken.jpg");
        when(fetcher.fetch(eq(PHOTO), any(), anyLong(), any()))
                .thenThrow(new ImportSourceException(PageFetcher.PAGE_UNREACHABLE));
        when(fetcher.fetch(eq(broken), any(), anyLong(), any()))
                .thenReturn(new PageFetcher.FetchedPage(broken, "image/jpeg", null, new byte[]{1, 2, 3}));

        assertThat(source.photo(PHOTO, TIME)).isEmpty();
        assertThat(source.photo(broken, TIME)).isEmpty();
    }
}
