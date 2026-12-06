package com.calendories.server.recipeimport;

public enum ImportAttemptStatus {
    PENDING,
    SUCCEEDED,
    FAILED,
    PROVIDER_REJECTED,
    PROVIDER_LIMIT,
    EXTRA_REQUEST,
    SOURCE_FAILED
}
