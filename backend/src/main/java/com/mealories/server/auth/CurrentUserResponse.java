package com.mealories.server.auth;

public record CurrentUserResponse(String userId, String email, String name, String role) {
}
