package com.calendories.server.recipeimport;

import com.calendories.server.recipe.RecipeImageType;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.Set;

@Slf4j
@Component
@RequiredArgsConstructor
public class WebRecipeSource {

    static final long MAX_PAGE_BYTES = 3L * 1024 * 1024;
    static final String NO_RECIPE_ON_PAGE = "recipe-import.no-recipe-on-page";
    static final String PDF_TYPE = "application/pdf";
    static final Set<String> LINK_TYPES = Set.of("text/html", "application/xhtml+xml", PDF_TYPE);
    static final Set<String> IMAGE_TYPES = Set.of("image/jpeg", "image/png", "image/webp");

    private final PageFetcher fetcher;
    private final PdfRecipeSource pdfSource;
    private final YouTubeRecipeSource youTubeSource;
    private final TikTokRecipeSource tikTokSource;

    ImportSource read(URI link, Duration timeLeft) {
        if (YouTubeRecipeSource.supports(link)) {
            return youTubeSource.read(link, timeLeft);
        }
        if (TikTokRecipeSource.supports(link)) {
            return tikTokSource.read(link, timeLeft);
        }
        long deadline = System.nanoTime() + timeLeft.toNanos();
        PageFetcher.FetchedPage page = fetcher.fetch(link, LINK_TYPES, PdfRecipeSource.MAX_PDF_BYTES, timeLeft);
        if (PDF_TYPE.equals(page.mediaType())) {
            return pdfSource.read(page.body(), link.toString(), Duration.ofNanos(deadline - System.nanoTime()));
        }
        if (page.body().length > MAX_PAGE_BYTES) {
            throw new ImportSourceException(PageFetcher.PAGE_TOO_LARGE);
        }
        RecipePage.Content content = RecipePage.read(page.body(), page.charset(), page.uri())
                .orElseThrow(() -> new ImportSourceException(NO_RECIPE_ON_PAGE));
        return new ImportSource(content.text(), List.of(), link.toString(), content.photo());
    }

    Optional<ImportSource.Image> photo(URI photo, Duration timeLeft) {
        try {
            byte[] content = fetcher.fetch(photo, IMAGE_TYPES, RecipeImportService.MAX_IMAGE_BYTES, timeLeft).body();
            return RecipeImageType.detect(content).map(type -> new ImportSource.Image(content, type));
        } catch (ImportSourceException exception) {
            log.info("Could not download the recipe photo: {}", exception.getMessageKey());
            return Optional.empty();
        }
    }
}
