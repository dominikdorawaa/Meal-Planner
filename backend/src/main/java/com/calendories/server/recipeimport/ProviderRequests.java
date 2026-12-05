package com.calendories.server.recipeimport;

import java.time.Duration;

public interface ProviderRequests {

    boolean reserve();

    void dailyLimitReached();

    Duration timeLeft();
}
