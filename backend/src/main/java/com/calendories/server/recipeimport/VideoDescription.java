package com.calendories.server.recipeimport;

import java.net.URI;
import java.util.List;

final class VideoDescription {

    static final String NO_RECIPE_IN_VIDEO = "recipe-import.no-recipe-in-video";

    private static final String TEXT = """
            This is the title and description of a cooking video. Return no recipes when the description does not \
            list the ingredients.

            Title: %s

            Description:
            %s""";

    private VideoDescription() {
    }

    static ImportSource source(String title, String description, String videoPage, URI photo) {
        if (description.isBlank()) {
            throw new ImportSourceException(NO_RECIPE_IN_VIDEO);
        }
        return new ImportSource(TEXT.formatted(title, description.trim()), List.of(), videoPage, photo, false,
                NO_RECIPE_IN_VIDEO);
    }
}
