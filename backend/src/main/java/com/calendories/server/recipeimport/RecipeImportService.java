package com.calendories.server.recipeimport;

import com.calendories.server.handler.ApiException;
import com.calendories.server.recipe.RecipeImageStorage;
import com.calendories.server.recipe.RecipeImageType;
import com.calendories.server.recipe.RecipeService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class RecipeImportService {

    static final long MAX_IMAGE_BYTES = 5L * 1024 * 1024;
    static final int MAX_TEXT_LENGTH = 20_000;
    static final String SOURCE_MISSING = "recipe-import.source-missing";
    static final String TEXT_TOO_LONG = "recipe-import.text-too-long";
    static final String IMAGE_TOO_LARGE = "recipe-import.image-too-large";
    static final String IMAGE_UNSUPPORTED = "recipe-import.image-unsupported";
    static final String NO_RECIPE = "recipe-import.no-recipe";
    static final String BUSY = "recipe-import.busy";
    static final String FAILED = "recipe-import.failed";
    static final String NOT_CONFIGURED = "recipe-import.not-configured";

    private final RecipeService recipeService;
    private final RecipeImportQuota quota;
    private final RecipeReader reader;
    private final IngredientMatcher matcher;
    private final RecipeImageStorage storage;

    public ImportQuotaStatus quota(String email) {
        return quota.status(recipeService.requireUser(email).getId());
    }

    public RecipeImportResult importRecipes(MultipartFile file, String text, String email) {
        UUID userId = recipeService.requireUser(email).getId();
        ImportSource source = source(file, text);
        quota.ensureAllowed(userId);
        List<ExtractedRecipe> extracted = read(source, userId);
        if (extracted.isEmpty()) {
            quota.record(userId, false);
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, NO_RECIPE);
        }
        quota.record(userId, true);
        String imageUrl = extracted.size() == 1 && extracted.getFirst().dishPhoto() ? storePhoto(source, userId) : null;
        List<ImportedRecipe> recipes = extracted.stream()
                .map(recipe -> new ImportedRecipe(recipe.name(), recipe.portions(), recipe.prepTime(),
                        recipe.ingredients().stream().map(ingredient -> matcher.match(ingredient, email)).toList(),
                        recipe.steps(), imageUrl))
                .toList();
        return new RecipeImportResult(recipes, quota.status(userId));
    }

    private List<ExtractedRecipe> read(ImportSource source, UUID userId) {
        try {
            return reader.read(source, LocaleContextHolder.getLocale());
        } catch (RecipeReaderException exception) {
            log.warn("Recipe import failed: {}", exception.reason(), exception);
            if (exception.reason() == RecipeReaderException.Reason.NOT_CONFIGURED) {
                throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, NOT_CONFIGURED);
            }
            quota.record(userId, false);
            if (exception.reason() == RecipeReaderException.Reason.DAILY_LIMIT) {
                quota.markExhaustedForToday();
                throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, RecipeImportQuota.UNAVAILABLE_TODAY);
            }
            if (exception.reason() == RecipeReaderException.Reason.BUSY) {
                throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, BUSY);
            }
            throw new ApiException(HttpStatus.BAD_GATEWAY, FAILED);
        }
    }

    private static ImportSource source(MultipartFile file, String text) {
        String trimmed = text == null ? "" : text.trim();
        if (trimmed.length() > MAX_TEXT_LENGTH) {
            throw new ApiException(HttpStatus.BAD_REQUEST, TEXT_TOO_LONG);
        }
        if (file == null || file.isEmpty()) {
            if (trimmed.isEmpty()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, SOURCE_MISSING);
            }
            return new ImportSource(trimmed, null, null);
        }
        if (file.getSize() > MAX_IMAGE_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, IMAGE_TOO_LARGE);
        }
        byte[] content = read(file);
        RecipeImageType type = RecipeImageType.detect(content)
                .orElseThrow(() -> new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, IMAGE_UNSUPPORTED));
        return new ImportSource(trimmed, content, type.contentType());
    }

    private String storePhoto(ImportSource source, UUID userId) {
        if (!source.hasImage()) {
            return null;
        }
        String extension = RecipeImageType.detect(source.image()).map(RecipeImageType::extension).orElse("jpg");
        try {
            return storage.store(userId + "/" + UUID.randomUUID() + "." + extension, source.image(), source.imageType());
        } catch (RuntimeException exception) {
            log.warn("Could not keep the imported dish photo", exception);
            return null;
        }
    }

    private static byte[] read(MultipartFile file) {
        try {
            return file.getBytes();
        } catch (IOException exception) {
            throw new ApiException(HttpStatus.BAD_REQUEST, SOURCE_MISSING);
        }
    }
}
