package com.mealories.server.handler;

import org.springframework.http.HttpStatus;

import java.util.Objects;
import java.util.stream.Stream;

public final class InputChecks {

    public static final int MAX_NAME_LENGTH = 255;
    static final String NAME_TOO_LONG = "validation.name.too-long";
    static final String NUTRITION_NEGATIVE = "validation.nutrition.negative";
    static final String PORTIONS_NOT_POSITIVE = "validation.portions.not-positive";

    private InputChecks() {
    }

    public static void require(boolean valid, String messageKey) {
        if (!valid) {
            throw new ApiException(HttpStatus.BAD_REQUEST, messageKey);
        }
    }

    public static void requireName(String name, String missingMessageKey) {
        require(name != null && !name.isBlank(), missingMessageKey);
        requireNameLength(name);
    }

    public static void requireNameLength(String name) {
        require(name == null || name.length() <= MAX_NAME_LENGTH, NAME_TOO_LONG);
    }

    public static void requireNutrition(Number... values) {
        requireNotNegative(NUTRITION_NEGATIVE, values);
    }

    public static void requireNotNegative(String messageKey, Number... values) {
        require(Stream.of(values).filter(Objects::nonNull).allMatch(InputChecks::isNotNegative), messageKey);
    }

    public static void requirePortions(Double portions) {
        require(portions == null || isNotNegative(portions) && portions > 0, PORTIONS_NOT_POSITIVE);
    }

    public static boolean isNotNegative(Number value) {
        double number = value.doubleValue();
        return Double.isFinite(number) && number >= 0;
    }
}
