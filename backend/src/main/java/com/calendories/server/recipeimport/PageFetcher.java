package com.calendories.server.recipeimport;

import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.apache.hc.client5.http.classic.methods.HttpGet;
import org.apache.hc.client5.http.config.ConnectionConfig;
import org.apache.hc.client5.http.config.RequestConfig;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.apache.hc.client5.http.impl.classic.HttpClients;
import org.apache.hc.client5.http.impl.io.PoolingHttpClientConnectionManagerBuilder;
import org.apache.hc.core5.http.ClassicHttpResponse;
import org.apache.hc.core5.http.ContentType;
import org.apache.hc.core5.http.Header;
import org.apache.hc.core5.http.HttpEntity;
import org.apache.hc.core5.http.HttpHeaders;
import org.apache.hc.core5.util.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.URI;
import java.nio.charset.Charset;
import java.time.Duration;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Predicate;

@Slf4j
@Component
public class PageFetcher {

    record FetchedPage(URI uri, String mediaType, Charset charset, byte[] body) {
    }

    static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);
    static final Duration TOTAL_TIMEOUT = Duration.ofSeconds(10);
    static final int MAX_REDIRECTS = 5;
    static final String USER_AGENT = "Mozilla/5.0 (compatible; Calendories/1.0)";
    static final String PAGE_UNREACHABLE = "recipe-import.page-unreachable";
    static final String PAGE_BLOCKED = "recipe-import.page-blocked";
    static final String PAGE_TOO_LARGE = "recipe-import.page-too-large";

    private static final Set<Integer> REDIRECTS = Set.of(301, 302, 303, 307, 308);
    private static final Set<Integer> BLOCKED = Set.of(401, 403, 429);
    private static final int BUFFER_SIZE = 8192;

    private final CloseableHttpClient client;
    private final ExecutorService exchanges = Executors.newVirtualThreadPerTaskExecutor();
    private final Set<Integer> ports;

    @Autowired
    public PageFetcher() {
        this(PublicAddresses::allowed, InetAddress::getAllByName, RecipeLinks.WEB_PORTS);
    }

    PageFetcher(Predicate<InetAddress> allowed, PublicDnsResolver.Lookup lookup, Set<Integer> ports) {
        this.ports = ports;
        this.client = HttpClients.custom()
                .setConnectionManager(PoolingHttpClientConnectionManagerBuilder.create()
                        .setDnsResolver(new PublicDnsResolver(allowed, lookup))
                        .setDefaultConnectionConfig(ConnectionConfig.custom()
                                .setConnectTimeout(Timeout.of(CONNECT_TIMEOUT))
                                .setSocketTimeout(Timeout.of(TOTAL_TIMEOUT))
                                .build())
                        .build())
                .disableRedirectHandling()
                .disableCookieManagement()
                .disableAuthCaching()
                .disableAutomaticRetries()
                .setUserAgent(USER_AGENT)
                .build();
    }

    FetchedPage fetch(URI start, Set<String> mediaTypes, long maxBytes, Duration timeLeft) {
        long deadline = System.nanoTime() + Math.min(TOTAL_TIMEOUT.toNanos(), timeLeft.toNanos());
        URI uri = start;
        for (int redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
            Optional<String> problem = RecipeLinks.problem(uri, ports);
            if (problem.isPresent()) {
                throw new ImportSourceException(problem.get());
            }
            Response response = request(uri, mediaTypes, maxBytes, deadline);
            if (response.location() == null) {
                return response.page();
            }
            uri = response.location();
        }
        throw new ImportSourceException(PAGE_UNREACHABLE);
    }

    private record Response(FetchedPage page, URI location) {
    }

    private Response request(URI uri, Set<String> mediaTypes, long maxBytes, long deadline) {
        Duration left = Duration.ofNanos(deadline - System.nanoTime());
        if (left.isNegative() || left.isZero()) {
            throw new ImportSourceException(PAGE_UNREACHABLE);
        }
        HttpGet get = new HttpGet(uri);
        get.setHeader(HttpHeaders.ACCEPT, String.join(", ", mediaTypes) + ", */*;q=0.1");
        get.setHeader(HttpHeaders.ACCEPT_LANGUAGE, "pl,en;q=0.8");
        get.setConfig(RequestConfig.custom()
                .setResponseTimeout(Timeout.of(left))
                .setConnectionRequestTimeout(Timeout.of(left))
                .build());
        Future<Response> exchange = exchanges.submit(() -> exchange(get, uri, mediaTypes, maxBytes, deadline));
        try {
            return exchange.get(left.toNanos(), TimeUnit.NANOSECONDS);
        } catch (TimeoutException exception) {
            throw new ImportSourceException(PAGE_UNREACHABLE, exception);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new ImportSourceException(PAGE_UNREACHABLE, exception);
        } catch (ExecutionException exception) {
            if (exception.getCause() instanceof RuntimeException cause) {
                throw cause;
            }
            throw new ImportSourceException(PAGE_UNREACHABLE, exception.getCause());
        } finally {
            get.cancel();
            exchange.cancel(true);
        }
    }

    private Response exchange(HttpGet get, URI uri, Set<String> mediaTypes, long maxBytes, long deadline) {
        ClassicHttpResponse response = null;
        try {
            response = client.executeOpen(null, get, null);
            return handle(uri, response, mediaTypes, maxBytes, deadline);
        } catch (PublicDnsResolver.BlockedAddressException exception) {
            throw new ImportSourceException(RecipeLinks.ADDRESS_NOT_ALLOWED, exception);
        } catch (IOException exception) {
            log.info("Could not fetch a recipe page: {}", exception.toString());
            throw new ImportSourceException(PAGE_UNREACHABLE, exception);
        } finally {
            get.cancel();
            closeQuietly(response);
        }
    }

    private static void closeQuietly(ClassicHttpResponse response) {
        if (response == null) {
            return;
        }
        try {
            response.close();
        } catch (IOException exception) {
            log.debug("Could not close a recipe page response", exception);
        }
    }

    private static Response handle(URI uri, ClassicHttpResponse response, Set<String> mediaTypes, long maxBytes,
                                   long deadline) throws IOException {
        int status = response.getCode();
        if (REDIRECTS.contains(status)) {
            Header location = response.getFirstHeader(HttpHeaders.LOCATION);
            if (location == null) {
                throw new ImportSourceException(PAGE_UNREACHABLE);
            }
            return new Response(null, redirect(uri, location.getValue()));
        }
        if (BLOCKED.contains(status)) {
            throw new ImportSourceException(PAGE_BLOCKED);
        }
        if (status < 200 || status >= 300) {
            throw new ImportSourceException(PAGE_UNREACHABLE);
        }
        HttpEntity entity = response.getEntity();
        if (entity == null) {
            throw new ImportSourceException(PAGE_UNREACHABLE);
        }
        ContentType contentType = ContentType.parseLenient(entity.getContentType());
        String mediaType = contentType == null ? "" : contentType.getMimeType().toLowerCase(Locale.ROOT);
        if (!mediaTypes.contains(mediaType)) {
            throw new ImportSourceException(WebRecipeSource.NO_RECIPE_ON_PAGE);
        }
        if (entity.getContentLength() > maxBytes) {
            throw new ImportSourceException(PAGE_TOO_LARGE);
        }
        Charset charset = contentType.getCharset();
        return new Response(new FetchedPage(uri, mediaType, charset, read(entity, maxBytes, deadline)), null);
    }

    private static URI redirect(URI uri, String location) {
        Optional<URI> parsed = RecipeLinks.parse(uri.resolve(location.trim().replace(" ", "%20")).toString());
        return parsed.orElseThrow(() -> new ImportSourceException(RecipeLinks.LINK_INVALID));
    }

    private static byte[] read(HttpEntity entity, long maxBytes, long deadline) throws IOException {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        byte[] buffer = new byte[BUFFER_SIZE];
        InputStream content = entity.getContent();
        int read;
        while ((read = content.read(buffer)) != -1) {
            if (body.size() + read > maxBytes) {
                throw new ImportSourceException(PAGE_TOO_LARGE);
            }
            if (System.nanoTime() > deadline) {
                throw new ImportSourceException(PAGE_UNREACHABLE);
            }
            body.write(buffer, 0, read);
        }
        return body.toByteArray();
    }

    @PreDestroy
    void close() throws IOException {
        exchanges.shutdownNow();
        client.close();
    }
}
