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
    static final Set<String> PAGE_TYPES = Set.of("text/html", "application/xhtml+xml");
    static final Set<String> IMAGE_TYPES = Set.of("image/jpeg", "image/png", "image/webp");

    private final PageFetcher fetcher;

    ImportSource read(URI link, Duration timeLeft) {
        PageFetcher.FetchedPage page = fetcher.fetch(link, PAGE_TYPES, MAX_PAGE_BYTES, timeLeft);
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
