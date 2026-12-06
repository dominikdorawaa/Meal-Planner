package com.calendories.server.recipeimport;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

final class RecipeLinks {

    static final int MAX_LENGTH = 2048;
    static final Set<Integer> WEB_PORTS = Set.of(80, 443);
    static final String LINK_INVALID = "recipe-import.link-invalid";
    static final String ADDRESS_NOT_ALLOWED = "recipe-import.address-not-allowed";
    static final String SCREENSHOT_NEEDED = "recipe-import.screenshot-needed";
    static final Set<String> SCREENSHOT_PLATFORMS = Set.of("tiktok.com", "instagram.com");

    private static final Set<String> SCHEMES = Set.of("http", "https");
    private static final String WWW = "www.";

    private RecipeLinks() {
    }

    static Optional<URI> parse(String link) {
        String trimmed = link == null ? "" : link.trim();
        if (trimmed.isEmpty() || trimmed.length() > MAX_LENGTH) {
            return Optional.empty();
        }
        try {
            URI uri = new URI(trimmed.replace(" ", "%20"));
            if (uri.getScheme() == null || uri.getHost() == null) {
                return Optional.empty();
            }
            String encoded = uri.toASCIIString();
            return encoded.length() > MAX_LENGTH ? Optional.empty() : Optional.of(URI.create(encoded));
        } catch (URISyntaxException | IllegalArgumentException exception) {
            return Optional.empty();
        }
    }

    static Optional<String> problem(URI uri, Set<Integer> ports) {
        if (uri.getScheme() == null || uri.getHost() == null) {
            return Optional.of(LINK_INVALID);
        }
        if (!SCHEMES.contains(uri.getScheme().toLowerCase(Locale.ROOT)) || uri.getRawUserInfo() != null) {
            return Optional.of(ADDRESS_NOT_ALLOWED);
        }
        if (uri.getPort() != -1 && !ports.contains(uri.getPort())) {
            return Optional.of(ADDRESS_NOT_ALLOWED);
        }
        return Optional.empty();
    }

    static boolean needsScreenshot(URI uri) {
        return isOn(uri, SCREENSHOT_PLATFORMS);
    }

    static boolean isOn(URI uri, Set<String> platforms) {
        String host = host(uri);
        return platforms.stream()
                .anyMatch(platform -> host.equals(platform) || host.endsWith("." + platform));
    }

    static String label(URI uri) {
        String host = host(uri);
        return host.startsWith(WWW) ? host.substring(WWW.length()) : host;
    }

    private static String host(URI uri) {
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        return host.endsWith(".") ? host.substring(0, host.length() - 1) : host;
    }
}
