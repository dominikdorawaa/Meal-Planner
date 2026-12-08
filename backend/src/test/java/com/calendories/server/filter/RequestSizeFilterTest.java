package com.calendories.server.filter;

import com.calendories.server.handler.ApiException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletInputStream;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.DelegatingServletInputStream;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.servlet.ModelAndView;
import org.springframework.web.servlet.i18n.AcceptHeaderLocaleResolver;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

class RequestSizeFilterTest {

    private static final int SMALL = 1024;
    private static final int LARGE = 17 * 1024;

    private static RequestSizeFilter filter(Duration maxWait) {
        return new RequestSizeFilter(new AcceptHeaderLocaleResolver(), (request, response, handler, exception) -> {
            response.setStatus(((ApiException) exception).getStatus().value());
            return new ModelAndView();
        }, maxWait);
    }

    private static MockHttpServletRequest request(int size) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/recipes");
        request.setContentType("application/json");
        request.setContent(new byte[size]);
        request.setUserPrincipal(() -> "user@example.com");
        return request;
    }

    private static int send(RequestSizeFilter filter, MockHttpServletRequest request, FilterChain chain) throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, chain);
        return response.getStatus();
    }

    private static int send(RequestSizeFilter filter, int size) throws Exception {
        return send(filter, request(size), (request, response) ->
                assertThat(request.getInputStream().readAllBytes()).hasSize(size));
    }

    private static void whileBusy(RequestSizeFilter filter, int requestCount, Check check) throws Exception {
        CountDownLatch admitted = new CountDownLatch(requestCount);
        CountDownLatch started = new CountDownLatch(RequestSizeFilter.MAX_LARGE_REQUESTS);
        CountDownLatch finish = new CountDownLatch(1);
        try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int index = 0; index < requestCount; index++) {
                MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/recipes") {
                    @Override
                    public ServletInputStream getInputStream() {
                        admitted.countDown();
                        return super.getInputStream();
                    }
                };
                request.setContent(new byte[LARGE]);
                request.setUserPrincipal(() -> "user@example.com");
                executor.submit(() -> send(filter, request, (handled, response) -> {
                    started.countDown();
                    try {
                        finish.await();
                    } catch (InterruptedException exception) {
                        Thread.currentThread().interrupt();
                    }
                }));
            }
            try {
                assertThat(admitted.await(10, TimeUnit.SECONDS)).isTrue();
                assertThat(started.await(10, TimeUnit.SECONDS)).isTrue();
                check.run();
            } finally {
                finish.countDown();
            }
        }
    }

    private interface Check {

        void run() throws Exception;
    }

    @Test
    void handlesFourLargeRequestsAtOnce() throws Exception {
        RequestSizeFilter filter = filter(Duration.ofMillis(500));

        whileBusy(filter, 4, () -> {
            assertThat(send(filter, LARGE)).isEqualTo(503);
            assertThat(send(filter, SMALL)).isEqualTo(200);
        });

        assertThat(send(filter, LARGE)).isEqualTo(200);
    }

    @Test
    void refusesLargeRequestsAtOnceWhenTooManyWait() throws Exception {
        RequestSizeFilter filter = filter(Duration.ofSeconds(20));

        whileBusy(filter, 20, () -> {
            long start = System.nanoTime();
            assertThat(send(filter, LARGE)).isEqualTo(503);
            assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofSeconds(5));
        });
    }

    @Test
    void anonymousRequestsDoNotTakePlacesOfSignedInUsers() throws Exception {
        RequestSizeFilter filter = filter(Duration.ofSeconds(20));
        CountDownLatch reading = new CountDownLatch(RequestSizeFilter.MAX_ADMITTED_REQUESTS);
        CountDownLatch finish = new CountDownLatch(1);
        try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int index = 0; index < RequestSizeFilter.MAX_ADMITTED_REQUESTS; index++) {
                MockHttpServletRequest stalled = new MockHttpServletRequest("POST", "/api/auth/login") {
                    @Override
                    public ServletInputStream getInputStream() {
                        reading.countDown();
                        try {
                            finish.await();
                        } catch (InterruptedException exception) {
                            Thread.currentThread().interrupt();
                        }
                        return super.getInputStream();
                    }
                };
                stalled.addHeader("Transfer-Encoding", "chunked");
                executor.submit(() -> send(filter, stalled, (request, response) -> {
                }));
            }
            try {
                assertThat(reading.await(10, TimeUnit.SECONDS)).isTrue();
                assertThat(send(filter, LARGE)).isEqualTo(200);
            } finally {
                finish.countDown();
            }
        }
    }

    @Test
    void stopsReadingSlowRequests() throws Exception {
        MockHttpServletRequest slow = new MockHttpServletRequest("POST", "/api/recipes") {
            @Override
            public ServletInputStream getInputStream() {
                return new DelegatingServletInputStream(new ByteArrayInputStream(new byte[LARGE])) {
                    @Override
                    public int read(byte[] buffer, int offset, int length) throws IOException {
                        try {
                            Thread.sleep(40);
                        } catch (InterruptedException exception) {
                            Thread.currentThread().interrupt();
                        }
                        return super.read(buffer, offset, 1);
                    }
                };
            }
        };
        slow.addHeader("Transfer-Encoding", "chunked");

        assertThat(send(filter(Duration.ofMillis(100)), slow, (request, response) -> {
            throw new AssertionError("A slow request was handled");
        })).isEqualTo(408);
    }

    @Test
    void stopsWaitingWhenInterrupted() throws Exception {
        Thread.currentThread().interrupt();

        assertThat(send(filter(Duration.ofSeconds(1)), LARGE)).isEqualTo(503);
        assertThat(Thread.interrupted()).isTrue();
    }
}
