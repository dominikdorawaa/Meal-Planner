package com.mealories.server.auth;

public record ClerkIdentity(String userId, String email, boolean emailVerified) {
}
