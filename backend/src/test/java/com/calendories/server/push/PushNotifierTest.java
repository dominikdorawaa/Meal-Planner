package com.calendories.server.push;

import com.calendories.server.net.PublicAddresses;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.function.Predicate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class PushNotifierTest {

    private static final UUID USER = UUID.randomUUID();
    private static final PushMessage MESSAGE = new PushMessage("Recipe ready", "Omelette", UUID.randomUUID());
    private static final TestVapidKeys KEYS = TestVapidKeys.generate();

    private final PushSubscriptionRepository repository = mock(PushSubscriptionRepository.class);
    private final List<String> received = new CopyOnWriteArrayList<>();
    private final CountDownLatch release = new CountDownLatch(1);
    private HttpServer server;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.createContext("/", exchange -> {
            String path = exchange.getRequestURI().getPath();
            received.add(String.join(" ", path,
                    exchange.getRequestHeaders().getFirst("Content-Encoding"),
                    exchange.getRequestHeaders().getFirst("TTL"),
                    exchange.getRequestHeaders().getFirst("Urgency"),
                    exchange.getRequestHeaders().getFirst("Authorization").substring(0, 5)));
            if (path.equals("/slow")) {
                try {
                    release.await();
                } catch (InterruptedException exception) {
                    Thread.currentThread().interrupt();
                }
            }
            exchange.sendResponseHeaders(path.equals("/slow") ? 201 : Integer.parseInt(path.substring(1)), -1);
            exchange.close();
        });
        server.start();
    }

    @AfterEach
    void stop() {
        release.countDown();
        server.stop(0);
    }

    @Test
    void deliversToEveryDeviceAndForgetsTheOnesThatAreGone() {
        PushSubscription gone = subscription("/410");
        PushSubscription missing = subscription("/404");
        when(repository.findByUserId(USER)).thenReturn(List.of(subscription("/201"), subscription("/500"), gone, missing));

        notifier(KEYS.vapid(), address -> true, Duration.ofSeconds(10)).send(USER, MESSAGE);

        assertThat(received).containsExactlyInAnyOrder("/201 aes128gcm 86400 high vapid", "/500 aes128gcm 86400 high vapid",
                "/410 aes128gcm 86400 high vapid", "/404 aes128gcm 86400 high vapid");
        verify(repository).remove(gone.getId());
        verify(repository).remove(missing.getId());
    }

    @Test
    void neverConnectsToPrivateAddresses() {
        when(repository.findByUserId(USER)).thenReturn(List.of(subscription("/410")));

        notifier(KEYS.vapid(), PublicAddresses::allowed, Duration.ofSeconds(10)).send(USER, MESSAGE);

        assertThat(received).isEmpty();
        verify(repository, never()).remove(any());
    }

    @Test
    void givesUpOnASlowPushService() {
        when(repository.findByUserId(USER)).thenReturn(List.of(subscription("/slow")));
        long started = System.nanoTime();

        notifier(KEYS.vapid(), address -> true, Duration.ofMillis(500)).send(USER, MESSAGE);

        assertThat(Duration.ofNanos(System.nanoTime() - started)).isLessThan(Duration.ofSeconds(5));
    }

    @Test
    void ignoresDatabaseProblems() {
        when(repository.findByUserId(USER)).thenThrow(new IllegalStateException("database down"));

        notifier(KEYS.vapid(), address -> true, Duration.ofSeconds(10)).send(USER, MESSAGE);

        assertThat(received).isEmpty();
    }

    @Test
    void doesNothingWhenPushIsNotConfigured() throws IOException {
        PushNotifier notifier = notifier(new Vapid("", "", ""), address -> true, Duration.ofSeconds(10));

        notifier.send(USER, MESSAGE);
        notifier.close();

        verifyNoInteractions(repository);
    }

    private PushNotifier notifier(Vapid vapid, Predicate<InetAddress> allowed, Duration timeout) {
        return new PushNotifier(vapid, repository, JsonMapper.builder().build(), allowed, InetAddress::getAllByName, timeout);
    }

    private PushSubscription subscription(String path) {
        PushSubscription subscription = new PushSubscription();
        ReflectionTestUtils.setField(subscription, "id", UUID.randomUUID());
        ReflectionTestUtils.setField(subscription, "endpoint", "http://127.0.0.1:" + server.getAddress().getPort() + path);
        ReflectionTestUtils.setField(subscription, "p256dh", TestVapidKeys.generate().publicKey());
        ReflectionTestUtils.setField(subscription, "auth", TestVapidKeys.encode(new byte[16]));
        return subscription;
    }
}
