package com.calendories.server.recipeimport;

import lombok.Getter;

@Getter
public class ImportSourceException extends RuntimeException {

    private final String messageKey;

    public ImportSourceException(String messageKey) {
        super(messageKey);
        this.messageKey = messageKey;
    }

    public ImportSourceException(String messageKey, Throwable cause) {
        super(messageKey, cause);
        this.messageKey = messageKey;
    }
}
