package com.mealories.server.push;

import java.util.UUID;

public record PushMessage(String title, String body, UUID importId) {
}
