package com.calendories.server.recipeimport;

import com.calendories.server.net.PublicAddresses;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PageFetcherTest {

    private static final Set<String> HTML = Set.of("text/html");
    private static final Duration ENOUGH_TIME = Duration.ofSeconds(5);
    private static final InetAddress SERVER = address("127.0.0.1");
    private static final InetAddress PRIVATE = address("127.0.0.2");

    private HttpServer server;
    private int port;
    private final Map<String, Handler> pages = new ConcurrentHashMap<>();
    private final List<String> userAgents = new CopyOnWriteArrayList<>();

    private interface Handler {
        void handle(HttpExchange exchange) throws IOException;
    }

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(SERVER, 0), 0);
        server.createContext("/", exchange -> {
            userAgents.add(exchange.getRequestHeaders().getFirst("User-Agent"));
            Handler handler = pages.get(exchange.getRequestURI().getPath());
            if (handler == null) {
                exchange.sendResponseHeaders(404, -1);
            } else {
                handler.handle(exchange);
            }
            exchange.close();
        });
        server.start();
        port = server.getAddress().getPort();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private PageFetcher fetcher(java.util.function.Predicate<InetAddress> allowed) {
        return new PageFetcher(allowed, PageFetcherTest::lookup, Set.of(port));
    }

    private PageFetcher openFetcher() {
        return fetcher(address -> address.equals(SERVER));
    }

    private static InetAddress[] lookup(String host) throws UnknownHostException {
        return switch (host) {
            case "recipes.test", "127.0.0.1" -> new InetAddress[]{SERVER};
            case "private.test" -> new InetAddress[]{PRIVATE};
            case "mixed.test" -> new InetAddress[]{SERVER, PRIVATE};
            case "empty.test" -> new InetAddress[0];
            default -> throw new UnknownHostException(host);
        };
    }

    private URI page(String host, String path) {
        return URI.create("http://" + host + ":" + port + path);
    }

    private void html(String path, String body) {
        pages.put(path, exchange -> send(exchange, 200, "text/html; charset=UTF-8", body.getBytes(StandardCharsets.UTF_8)));
    }

    private static void send(HttpExchange exchange, int status, String type, byte[] body) throws IOException {
        exchange.getResponseHeaders().add("Content-Type", type);
        exchange.sendResponseHeaders(status, body.length);
        try (OutputStream output = exchange.getResponseBody()) {
            output.write(body);
        }
    }

    private void redirect(String path, String location) {
        pages.put(path, exchange -> {
            exchange.getResponseHeaders().add("Location", location);
            exchange.sendResponseHeaders(302, -1);
        });
    }

    private static String failure(Runnable call) {
        try {
            call.run();
        } catch (ImportSourceException exception) {
            return exception.getMessageKey();
        }
        throw new AssertionError("Expected the fetch to fail");
    }

    @Test
    void fetchesAPageWithItsTypeAndCharset() {
        html("/przepis", "<p>Żurek</p>");

        PageFetcher.FetchedPage fetched = openFetcher().fetch(page("recipes.test", "/przepis"), HTML, 1000, ENOUGH_TIME);

        assertThat(new String(fetched.body(), StandardCharsets.UTF_8)).isEqualTo("<p>Żurek</p>");
        assertThat(fetched.mediaType()).isEqualTo("text/html");
        assertThat(fetched.charset()).isEqualTo(StandardCharsets.UTF_8);
        assertThat(fetched.uri()).isEqualTo(page("recipes.test", "/przepis"));
        assertThat(userAgents).containsExactly(PageFetcher.USER_AGENT);
    }

    @Test
    void followsRelativeRedirects() {
        redirect("/old", "/new path");
        html("/new path", "<p>Nowy</p>");

        PageFetcher.FetchedPage fetched = openFetcher().fetch(page("recipes.test", "/old"), HTML, 1000, ENOUGH_TIME);

        assertThat(fetched.uri().getRawPath()).isEqualTo("/new%20path");
    }

    @Test
    void stopsAfterTooManyRedirects() {
        redirect("/loop", "/loop");

        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/loop"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(PageFetcher.PAGE_UNREACHABLE);
        assertThat(userAgents).hasSize(PageFetcher.MAX_REDIRECTS + 1);
    }

    @Test
    void refusesRedirectsToPrivateAddresses() {
        redirect("/jump", "http://private.test:" + port + "/secret");

        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/jump"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(RecipeLinks.ADDRESS_NOT_ALLOWED);
    }

    @Test
    void refusesRedirectsToOtherSchemesAndBrokenLocations() {
        redirect("/file", "file:///etc/passwd");
        redirect("/broken", "http://exa mple.com:abc/");
        pages.put("/nowhere", exchange -> exchange.sendResponseHeaders(301, -1));

        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/file"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(RecipeLinks.LINK_INVALID);
        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/broken"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(RecipeLinks.LINK_INVALID);
        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/nowhere"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(PageFetcher.PAGE_UNREACHABLE);
    }

    @Test
    void refusesHostsWithAnyBlockedAddress() {
        assertThat(failure(() -> openFetcher().fetch(page("private.test", "/"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(RecipeLinks.ADDRESS_NOT_ALLOWED);
        assertThat(failure(() -> openFetcher().fetch(page("mixed.test", "/"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(RecipeLinks.ADDRESS_NOT_ALLOWED);
        assertThat(userAgents).isEmpty();
    }

    @Test
    void checksAddressesWrittenAsNumbersWithTheSamePolicy() {
        html("/", "<p>local</p>");

        assertThat(failure(() -> fetcher(PublicAddresses::allowed).fetch(page("127.0.0.1", "/"), HTML, 1000,
                ENOUGH_TIME))).isEqualTo(RecipeLinks.ADDRESS_NOT_ALLOWED);
        assertThat(userAgents).isEmpty();
    }

    @Test
    void reportsUnknownHostsAndPortsOutsideTheAllowedOnes() {
        assertThat(failure(() -> openFetcher().fetch(page("unknown.test", "/"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(PageFetcher.PAGE_UNREACHABLE);
        assertThat(failure(() -> openFetcher().fetch(page("empty.test", "/"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(PageFetcher.PAGE_UNREACHABLE);
        assertThat(failure(() -> openFetcher().fetch(URI.create("http://recipes.test:1/"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(RecipeLinks.ADDRESS_NOT_ALLOWED);
    }

    @Test
    void tellsBlockedPagesApartFromMissingOnes() {
        pages.put("/forbidden", exchange -> exchange.sendResponseHeaders(403, -1));
        pages.put("/limited", exchange -> exchange.sendResponseHeaders(429, -1));
        pages.put("/broken", exchange -> exchange.sendResponseHeaders(500, -1));

        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/forbidden"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(PageFetcher.PAGE_BLOCKED);
        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/limited"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(PageFetcher.PAGE_BLOCKED);
        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/missing"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(PageFetcher.PAGE_UNREACHABLE);
        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/broken"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(PageFetcher.PAGE_UNREACHABLE);
    }

    @Test
    void rejectsOtherContentTypesAndEmptyBodies() {
        pages.put("/data", exchange -> send(exchange, 200, "application/json", "{}".getBytes(StandardCharsets.UTF_8)));
        pages.put("/untyped", exchange -> {
            exchange.sendResponseHeaders(200, 2);
            exchange.getResponseBody().write("hi".getBytes(StandardCharsets.UTF_8));
        });
        pages.put("/empty", exchange -> exchange.sendResponseHeaders(204, -1));

        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/data"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(WebRecipeSource.NO_RECIPE_ON_PAGE);
        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/untyped"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(WebRecipeSource.NO_RECIPE_ON_PAGE);
        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/empty"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(PageFetcher.PAGE_UNREACHABLE);
    }

    @Test
    void stopsReadingPagesOverTheSizeLimit() {
        html("/declared", "x".repeat(2000));
        pages.put("/streamed", exchange -> {
            exchange.getResponseHeaders().add("Content-Type", "text/html");
            exchange.sendResponseHeaders(200, 0);
            try (OutputStream output = exchange.getResponseBody()) {
                for (int chunk = 0; chunk < 100; chunk++) {
                    output.write(new byte[1000]);
                }
            } catch (IOException exception) {
                return;
            }
        });

        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/declared"), HTML, 1000, ENOUGH_TIME)))
                .isEqualTo(PageFetcher.PAGE_TOO_LARGE);
        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/streamed"), HTML, 5000, ENOUGH_TIME)))
                .isEqualTo(PageFetcher.PAGE_TOO_LARGE);
    }

    @Test
    void givesUpWhenNoTimeIsLeft() {
        html("/", "<p>late</p>");

        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/"), HTML, 1000, Duration.ZERO)))
                .isEqualTo(PageFetcher.PAGE_UNREACHABLE);
    }

    @Test
    void givesUpOnPagesThatAnswerTooSlowly() {
        pages.put("/slow", exchange -> {
            try {
                Thread.sleep(1500);
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
            }
            send(exchange, 200, "text/html", "<p>slow</p>".getBytes(StandardCharsets.UTF_8));
        });

        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/slow"), HTML, 1000,
                Duration.ofMillis(300)))).isEqualTo(PageFetcher.PAGE_UNREACHABLE);
    }

    @Test
    void stopsAtTheDeadlineWhenThePageStallsHalfway() {
        pages.put("/stalled", exchange -> {
            exchange.getResponseHeaders().add("Content-Type", "text/html");
            exchange.sendResponseHeaders(200, 0);
            OutputStream output = exchange.getResponseBody();
            output.write("<p>start".getBytes(StandardCharsets.UTF_8));
            output.flush();
            try {
                Thread.sleep(3000);
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
            }
        });
        long start = System.nanoTime();

        assertThat(failure(() -> openFetcher().fetch(page("recipes.test", "/stalled"), HTML, 1000,
                Duration.ofMillis(300)))).isEqualTo(PageFetcher.PAGE_UNREACHABLE);
        assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofMillis(1500));
    }

    @Test
    void stopsAtTheDeadlineWhenTheAddressLookupHangs() {
        PageFetcher fetcher = new PageFetcher(address -> true, host -> {
            try {
                Thread.sleep(3000);
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
            }
            return new InetAddress[]{SERVER};
        }, Set.of(port));
        long start = System.nanoTime();

        assertThat(failure(() -> fetcher.fetch(page("slow-dns.test", "/"), HTML, 1000, Duration.ofMillis(300))))
                .isEqualTo(PageFetcher.PAGE_UNREACHABLE);
        assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofMillis(1500));
    }

    private static InetAddress address(String literal) {
        try {
            return InetAddress.getByName(literal);
        } catch (UnknownHostException exception) {
            throw new IllegalStateException(exception);
        }
    }
}
