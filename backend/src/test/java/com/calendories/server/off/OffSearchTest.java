package com.calendories.server.off;

import com.calendories.server.product.ExtraNutrients;
import com.calendories.server.product.MeasureKindRepository;
import com.calendories.server.product.Product;
import com.calendories.server.product.ProductRepository;
import com.calendories.server.product.ProductSource;
import com.calendories.server.product.ProductStatus;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class OffSearchTest {

    private static final String VALID = "5900820000318";
    private static final String OTHER = "5901234123457";

    private final OffApiClient apiClient = mock(OffApiClient.class);
    private final ProductRepository productRepository = mock(ProductRepository.class);
    private final MeasureKindRepository measureKindRepository = mock(MeasureKindRepository.class);
    private final OffLookupService service = new OffLookupService(apiClient, productRepository, measureKindRepository,
            90, 8, Duration.ofHours(24));
    private final AtomicReference<String> requestedQuery = new AtomicReference<>();
    private HttpServer server;

    private static OffProduct product(String code, String name, boolean polish, Double kcal) {
        return new OffProduct(code, name, "Brand", kcal, 5.0, 2.0, 10.0, ExtraNutrients.NONE, "", polish,
                new OffMeasureFacts(null, "", "", null, "", List.of()));
    }

    private OffApiClient client(int status, String body) {
        try {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        } catch (IOException exception) {
            throw new IllegalStateException(exception);
        }
        server.createContext("/cgi/search.pl", exchange -> {
            requestedQuery.set(exchange.getRequestURI().getQuery());
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, bytes.length == 0 ? -1 : bytes.length);
            if (bytes.length > 0) {
                try (OutputStream out = exchange.getResponseBody()) {
                    out.write(bytes);
                }
            }
        });
        server.start();
        return new OffApiClient("http://127.0.0.1:" + server.getAddress().getPort(), "Test/1.0",
                Duration.ofSeconds(2), Duration.ofSeconds(2));
    }

    @AfterEach
    void stopServer() {
        if (server != null) {
            server.stop(0);
        }
    }

    @Test
    void keepsOnlyProductsThatPassTheImportRules() {
        when(apiClient.search("pasta")).thenReturn(List.of(
                product("123", "Pasta bez kodu", true, 100.0),
                product(OTHER, "Pasta foreign", false, 100.0),
                product(VALID, "???", true, 100.0),
                product(VALID, "Pasta bez kalorii", true, null),
                product(VALID, "Pasta pomidorowa", true, 100.0),
                product(VALID, "Pasta pomidorowa", true, 100.0)));

        List<OffProduct> found = service.search(" pasta ");

        assertThat(found).extracting(OffProduct::name).containsExactly("Pasta pomidorowa");
    }

    @Test
    void returnsAtMostFiveProducts() {
        List<String> codes = List.of("5900000000015", "5900000000022", "5900000000039", "5900000000046",
                "5900000000053", "5900000000060");
        when(apiClient.search("ser")).thenReturn(codes.stream()
                .map(code -> product(code, "Ser " + code, true, 100.0)).toList());

        assertThat(service.search("ser")).hasSize(OffLookupService.MAX_SEARCH_RESULTS);
    }

    @Test
    void searchesAtMostEightTimesPerMinute() {
        when(apiClient.search(anyString())).thenReturn(List.of());

        for (int i = 0; i < 9; i++) {
            service.search("ser");
        }

        verify(apiClient, times(8)).search("ser");
    }

    @Test
    void skipsBlankQueriesAndSurvivesFailures() {
        when(apiClient.search("ser")).thenThrow(new OffUnavailableException(new IllegalStateException("down")));

        assertThat(service.search(" ")).isEmpty();
        assertThat(service.search(null)).isEmpty();
        assertThat(service.search("ser")).isEmpty();
        verify(apiClient, times(1)).search(anyString());
    }

    @Test
    void reusesAProductAlreadySavedWithTheSameCode() {
        Product existing = new Product();
        when(productRepository.findByBarCodeAndStatusAndDeletedAtIsNull(VALID, ProductStatus.VERIFIED))
                .thenReturn(Optional.of(existing));

        assertThat(service.keep(product(VALID, "Pasta", true, 100.0))).isSameAs(existing);
        verify(productRepository, never()).saveAndFlush(any());
    }

    @Test
    void savesAChosenProductLikeAScannedOne() {
        when(productRepository.findByBarCodeAndStatusAndDeletedAtIsNull(VALID, ProductStatus.VERIFIED))
                .thenReturn(Optional.empty());
        when(productRepository.saveAndFlush(any())).thenAnswer(invocation -> invocation.getArgument(0));

        Product saved = service.keep(product(VALID, "Pasta", true, 100.0));

        assertThat(saved.getBarCode()).isEqualTo(VALID);
        assertThat(saved.getSource()).isEqualTo(ProductSource.OPEN_FOOD_FACTS);
        assertThat(saved.getStatus()).isEqualTo(ProductStatus.VERIFIED);
    }

    @Test
    void clientSearchesPolishProductsAndParsesThem() {
        OffApiClient searchClient = client(200, "{\"products\":[{\"code\":\"" + VALID + "\",\"product_name_pl\":\"Pasta\","
                + "\"nutriments\":{\"energy-kcal_100g\":100}}, 5]}");

        List<OffProduct> found = searchClient.search("pasta pomidorowa");

        assertThat(found).singleElement().satisfies(product -> {
            assertThat(product.code()).isEqualTo(VALID);
            assertThat(product.name()).isEqualTo("Pasta");
        });
        assertThat(requestedQuery.get()).contains("search_terms=pasta pomidorowa").contains("tag_0=poland")
                .contains("json=1");
    }

    @Test
    void clientReportsBrokenSearchAnswers() {
        assertThatThrownBy(() -> client(200, "{\"count\":0}").search("pasta"))
                .isInstanceOf(OffUnavailableException.class);
        stopServer();
        assertThatThrownBy(() -> client(200, "").search("pasta")).isInstanceOf(OffUnavailableException.class);
        stopServer();
        assertThatThrownBy(() -> client(503, "{}").search("pasta")).isInstanceOf(OffUnavailableException.class);
        stopServer();
        assertThatThrownBy(() -> client(200, "not json").search("pasta")).isInstanceOf(OffUnavailableException.class);
    }
}
