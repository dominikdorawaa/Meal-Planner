package com.calendories.server.recipeimport;

import java.util.List;

public enum RecipeImportStatus {
    QUEUED,
    READING,
    MATCHING,
    READY,
    FAILED;

    static final List<RecipeImportStatus> IN_PROGRESS = List.of(QUEUED, READING, MATCHING);

    boolean inProgress() {
        return IN_PROGRESS.contains(this);
    }
}
