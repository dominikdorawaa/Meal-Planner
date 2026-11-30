package com.calendories.server.off;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

@Component
public class OffApiClient {

    static final String FIELDS = "code,lang,product_name,product_name_pl,product_name_en,generic_name_pl,brands,quantity,"
            + "product_quantity,product_quantity_unit,serving_size,serving_quantity,serving_quantity_unit,categories_tags,"
            + "nutriments";

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    static final int SEARCH_PAGE_SIZE = 20;

    private final RestClient restClient;
    private final RestClient searchClient;

    public OffApiClient(@Value("${off.api.base-url:https://world.openfoodfacts.org}") String baseUrl,
                        @Value("${off.api.user-agent:Calendories/1.0 (https://github.com/dominikdorawaa/Meal-Planner)}") String userAgent,
                        @Value("${off.api.timeout:3s}") Duration timeout,
                        @Value("${off.api.search-timeout:5s}") Duration searchTimeout) {
        this.restClient = client(baseUrl, userAgent, timeout);
        this.searchClient = client(baseUrl, userAgent, searchTimeout);
    }

    private static RestClient client(String baseUrl, String userAgent, Duration timeout) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(timeout);
        requestFactory.setReadTimeout(timeout);
        return RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .defaultHeader(HttpHeaders.USER_AGENT, userAgent)
                .build();
    }

    public List<OffProduct> search(String query) {
        JsonNode response;
        try {
            String body = searchClient.get()
                    .uri("/cgi/search.pl?search_terms={query}&search_simple=1&action=process&json=1&page_size={size}"
                            + "&tagtype_0=countries&tag_contains_0=contains&tag_0=poland&fields={fields}",
                            query, SEARCH_PAGE_SIZE, FIELDS)
                    .retrieve()
                    .body(String.class);
            response = body == null ? null : MAPPER.readTree(body);
        } catch (RestClientException | JacksonException exception) {
            throw new OffUnavailableException(exception);
        }
        if (response == null || !response.path("products").isArray()) {
            throw new OffUnavailableException(new IllegalStateException("Unexpected Open Food Facts search response"));
        }
        List<OffProduct> products = new ArrayList<>();
        for (JsonNode node : response.path("products")) {
            if (node.isObject()) {
                products.add(OffProductParser.fromNode(node));
            }
        }
        return products;
    }

    public Optional<OffProduct> findProduct(String barCode) {
        JsonNode response;
        try {
            String body = restClient.get()
                    .uri("/api/v2/product/{code}?fields={fields}", barCode, FIELDS)
                    .retrieve()
                    .body(String.class);
            response = body == null ? null : MAPPER.readTree(body);
        } catch (RestClientResponseException exception) {
            if (exception.getStatusCode().value() == 404) {
                return Optional.empty();
            }
            throw new OffUnavailableException(exception);
        } catch (RestClientException | JacksonException exception) {
            throw new OffUnavailableException(exception);
        }
        JsonNode status = response == null ? null : response.path("status");
        if (status != null && status.isNumber() && status.asInt() == 0) {
            return Optional.empty();
        }
        if (status == null || !status.isNumber() || status.asInt() != 1 || !response.path("product").isObject()) {
            throw new OffUnavailableException(new IllegalStateException("Unexpected Open Food Facts response"));
        }
        return Optional.of(OffProductParser.fromNode(response.path("product")));
    }
}
