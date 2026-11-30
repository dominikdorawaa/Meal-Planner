package com.calendories.server.recipeimport;

public interface ProviderRequests {

    boolean reserve();

    void dailyLimitReached();
}
