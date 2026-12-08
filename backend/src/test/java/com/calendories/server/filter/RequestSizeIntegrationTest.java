package com.calendories.server.filter;

import com.calendories.server.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublisher;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "jwt.secret=test-only-jwt-secret-that-is-long-enough-for-hs256-signing")
@Import(TestcontainersConfiguration.class)
class RequestSizeIntegrationTest {

    private static final int LIMIT = 256 * 1024;

    @LocalServerPort
    private int port;

    private static byte[] loginOfSize(int size) {
        String start = "{\"email\":\"nobody@example.com\",\"password\":\"";
        String end = "\"}";
        return (start + "x".repeat(size - start.length() - end.length()) + end).getBytes(StandardCharsets.UTF_8);
    }

    private int send(String contentType, BodyPublisher body) throws IOException, InterruptedException {
        try (HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build()) {
            return client.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/auth/login"))
                    .header("Content-Type", contentType)
                    .POST(body)
                    .build(), HttpResponse.BodyHandlers.discarding()).statusCode();
        }
    }

    @Test
    void readsRequestsUpToTheLimit() throws Exception {
        assertThat(send("application/json", BodyPublishers.ofByteArray(loginOfSize(LIMIT)))).isEqualTo(401);
        assertThat(send("application/json",
                BodyPublishers.ofInputStream(() -> new ByteArrayInputStream(loginOfSize(LIMIT))))).isEqualTo(401);
    }

    @Test
    void rejectsLargerRequests() throws Exception {
        assertThat(send("application/json", BodyPublishers.ofByteArray(loginOfSize(LIMIT + 1)))).isEqualTo(413);
        assertThat(send("application/x-www-form-urlencoded", BodyPublishers.ofByteArray(new byte[LIMIT + 1]))).isEqualTo(413);
    }

    @Test
    void stopsReadingLargerRequestsOfUnknownSize() throws Exception {
        assertThat(send("application/json",
                BodyPublishers.ofInputStream(() -> new ByteArrayInputStream(loginOfSize(LIMIT + 1))))).isEqualTo(413);
    }
}
