package com.calendories.server.push;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/push")
@RequiredArgsConstructor
public class PushController {

    private final Vapid vapid;
    private final PushSubscriptions subscriptions;

    @GetMapping("/key")
    public PushKeyView key() {
        return new PushKeyView(vapid.publicKey());
    }

    @PutMapping("/subscription")
    public ResponseEntity<Void> subscribe(@RequestBody PushSubscriptionRequest request, Authentication authentication) {
        subscriptions.save(request, authentication.getName());
        return ResponseEntity.noContent().build();
    }
}
