package com.calendories.server.recipeimport;

public class RecipeReaderException extends RuntimeException {

    public enum Reason {
        NOT_CONFIGURED,
        DAILY_LIMIT,
        BUSY,
        FAILED
    }

    private final Reason reason;

    public RecipeReaderException(Reason reason, String message) {
        super(message);
        this.reason = reason;
    }

    public RecipeReaderException(Reason reason, Throwable cause) {
        super(cause);
        this.reason = reason;
    }

    public Reason reason() {
        return reason;
    }
}
