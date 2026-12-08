package com.calendories.server.filter;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

class RequestSizeFilterTest {

    private static final int LARGE = 17 * 1024;

    private final RequestSizeFilter filter = new RequestSizeFilter(Duration.ofMillis(20));
    private final AtomicInteger handled = new AtomicInteger();

    private static MockHttpServletRequest request(int size) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/recipes");
        request.setContentType("application/json");
        request.setContent(new byte[size]);
        return request;
    }

    private int send(int size, int nestedRequests, int nestedSize) throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        int[] nestedStatus = {response.getStatus()};
        filter.doFilter(request(size), response, (handledRequest, handledResponse) -> {
            handled.incrementAndGet();
            assertThat(handledRequest.getInputStream().readAllBytes()).hasSize(size);
            if (nestedRequests > 0) {
                try {
                    nestedStatus[0] = send(nestedRequests == 1 ? nestedSize : LARGE, nestedRequests - 1, nestedSize);
                } catch (Exception exception) {
                    throw new IllegalStateException(exception);
                }
            }
        });
        return response.getStatus() == 200 ? nestedStatus[0] : response.getStatus();
    }

    @Test
    void handlesFourLargeRequestsAtOnce() throws Exception {
        assertThat(send(LARGE, 3, LARGE)).isEqualTo(200);
        assertThat(handled).hasValue(4);
    }

    @Test
    void refusesTheFifthLargeRequestUntilAnotherOneEnds() throws Exception {
        assertThat(send(LARGE, 4, LARGE)).isEqualTo(503);
        assertThat(handled).hasValue(4);

        assertThat(send(LARGE, 0, LARGE)).isEqualTo(200);
    }

    @Test
    void smallRequestsDoNotWaitForLargeOnes() throws Exception {
        assertThat(send(LARGE, 4, 100)).isEqualTo(200);
        assertThat(handled).hasValue(5);
    }

    @Test
    void stopsWaitingWhenInterrupted() throws Exception {
        Thread.currentThread().interrupt();

        assertThat(send(LARGE, 0, LARGE)).isEqualTo(503);
        assertThat(Thread.interrupted()).isTrue();
    }
}
