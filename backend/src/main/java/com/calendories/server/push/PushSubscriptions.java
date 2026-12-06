package com.calendories.server.push;

import com.calendories.server.handler.ApiException;
import com.calendories.server.user.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PushSubscriptions {

    static final int MAX_PER_USER = 5;
    static final int MAX_ENDPOINT_LENGTH = 2048;
    static final int AUTH_BYTES = 16;
    static final String INVALID = "push.subscription-invalid";

    private final UserService userService;
    private final PushSubscriptionRepository repository;

    @Transactional
    public void save(PushSubscriptionRequest request, String email) {
        UUID userId = userService.requireUser(email).getId();
        if (!valid(request)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, INVALID);
        }
        repository.lockUser(userId);
        repository.upsert(UUID.randomUUID(), userId, request.endpoint(), request.keys().p256dh(),
                request.keys().auth(), Instant.now());
        repository.deleteOldest(userId, MAX_PER_USER);
    }

    private static boolean valid(PushSubscriptionRequest request) {
        if (request.endpoint() == null || request.endpoint().length() > MAX_ENDPOINT_LENGTH
                || request.keys() == null || request.keys().p256dh() == null || request.keys().auth() == null) {
            return false;
        }
        try {
            URI endpoint = URI.create(request.endpoint());
            P256.publicKey(Base64.getUrlDecoder().decode(request.keys().p256dh()));
            return "https".equalsIgnoreCase(endpoint.getScheme()) && endpoint.getHost() != null
                    && endpoint.getRawUserInfo() == null
                    && Base64.getUrlDecoder().decode(request.keys().auth()).length == AUTH_BYTES;
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }
}
