package com.calendories.server.recipeimport;

import java.time.Instant;

public record ImportQuotaStatus(int remaining, int limit, Instant resetsAt, boolean available) {
}
