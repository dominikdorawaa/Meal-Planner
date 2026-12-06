package com.calendories.server.push;

import com.calendories.server.net.PublicAddresses;
import com.calendories.server.net.PublicDnsResolver;
import com.calendories.server.net.PublicHttpClient;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.apache.hc.client5.http.classic.methods.HttpPost;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.apache.hc.core5.http.ClassicHttpResponse;
import org.apache.hc.core5.http.ContentType;
import org.apache.hc.core5.http.HttpHeaders;
import org.apache.hc.core5.http.io.entity.ByteArrayEntity;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.net.InetAddress;
import java.net.URI;
import java.security.GeneralSecurityException;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;

@Slf4j
@Component
public class PushNotifier {

    static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);
    static final Duration TOTAL_TIMEOUT = Duration.ofSeconds(10);
    static final Duration TIME_TO_LIVE = Duration.ofDays(1);

    private static final Set<Integer> GONE = Set.of(404, 410);

    private final Vapid vapid;
    private final PushSubscriptionRepository subscriptions;
    private final JsonMapper mapper;
    private final CloseableHttpClient client;
    private final Duration totalTimeout;

    @Autowired
    public PushNotifier(Vapid vapid, PushSubscriptionRepository subscriptions, JsonMapper mapper) {
        this(vapid, subscriptions, mapper, PublicAddresses::allowed, InetAddress::getAllByName, TOTAL_TIMEOUT);
    }

    PushNotifier(Vapid vapid, PushSubscriptionRepository subscriptions, JsonMapper mapper,
                 Predicate<InetAddress> allowed, PublicDnsResolver.Lookup lookup, Duration totalTimeout) {
        this.vapid = vapid;
        this.subscriptions = subscriptions;
        this.mapper = mapper;
        this.totalTimeout = totalTimeout;
        this.client = PublicHttpClient.create(allowed, lookup, CONNECT_TIMEOUT, TOTAL_TIMEOUT, "Calendories/1.0");
    }

    public void send(UUID userId, PushMessage message) {
        if (!vapid.enabled()) {
            return;
        }
        try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
            byte[] content = mapper.writeValueAsBytes(message);
            List<Callable<Void>> deliveries = subscriptions.findByUserId(userId).stream()
                    .map(subscription -> (Callable<Void>) () -> {
                        deliver(subscription, content);
                        return null;
                    })
                    .toList();
            executor.invokeAll(deliveries, totalTimeout.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
        } catch (RuntimeException exception) {
            log.warn("Could not send push notifications", exception);
        }
    }

    private void deliver(PushSubscription subscription, byte[] content) {
        URI endpoint = URI.create(subscription.getEndpoint());
        try {
            HttpPost post = new HttpPost(endpoint);
            post.setHeader(HttpHeaders.AUTHORIZATION, vapid.authorization(endpoint));
            post.setHeader(HttpHeaders.CONTENT_ENCODING, "aes128gcm");
            post.setHeader("TTL", TIME_TO_LIVE.toSeconds());
            post.setHeader("Urgency", "high");
            post.setEntity(new ByteArrayEntity(PushEncryption.encrypt(content,
                    Base64.getUrlDecoder().decode(subscription.getP256dh()),
                    Base64.getUrlDecoder().decode(subscription.getAuth())), ContentType.APPLICATION_OCTET_STREAM));
            int status = status(post);
            if (GONE.contains(status)) {
                subscriptions.remove(subscription.getId());
            } else if (status < 200 || status >= 300) {
                log.warn("Push service {} answered with status {}", endpoint.getHost(), status);
            }
        } catch (IOException | GeneralSecurityException | RuntimeException exception) {
            log.warn("Could not deliver a push notification to {}: {}", endpoint.getHost(), exception.toString());
        }
    }

    private int status(HttpPost post) throws IOException {
        try (ClassicHttpResponse response = client.executeOpen(null, post, null)) {
            return response.getCode();
        } finally {
            post.cancel();
        }
    }

    @PreDestroy
    void close() throws IOException {
        client.close();
    }
}
