package com.calendories.server.push;

import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.security.interfaces.ECPrivateKey;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;

@Slf4j
@Component
public class Vapid {

    static final Duration TOKEN_LIFETIME = Duration.ofHours(12);

    private final String publicKey;
    private final ECPrivateKey privateKey;
    private final String subject;

    public Vapid(@Value("${push.vapid.public-key:}") String publicKey,
                 @Value("${push.vapid.private-key:}") String privateKey,
                 @Value("${push.vapid.subject:}") String subject) {
        this.subject = subject;
        ECPrivateKey parsed = publicKey.isBlank() && privateKey.isBlank() ? null
                : matchingPrivateKey(publicKey, privateKey, subject);
        this.privateKey = parsed;
        this.publicKey = parsed == null ? null : publicKey;
    }

    private static ECPrivateKey matchingPrivateKey(String publicKey, String privateKey, String subject) {
        try {
            if (!subject.startsWith("mailto:") && !subject.startsWith("https://")) {
                throw new IllegalArgumentException("VAPID_SUBJECT must start with mailto: or https://");
            }
            ECPrivateKey parsed = P256.privateKey(Base64.getUrlDecoder().decode(privateKey));
            String token = Jwts.builder().subject(subject).signWith(parsed, Jwts.SIG.ES256).compact();
            Jwts.parser().verifyWith(P256.publicKey(Base64.getUrlDecoder().decode(publicKey))).build()
                    .parseSignedClaims(token);
            return parsed;
        } catch (IllegalArgumentException | JwtException exception) {
            log.error("Push notifications are off, check the VAPID settings: {}", exception.getMessage());
            return null;
        }
    }

    boolean enabled() {
        return privateKey != null;
    }

    String publicKey() {
        return publicKey;
    }

    String authorization(URI endpoint) {
        String token = Jwts.builder()
                .audience().single(endpoint.getScheme() + "://" + endpoint.getRawAuthority())
                .subject(subject)
                .expiration(Date.from(Instant.now().plus(TOKEN_LIFETIME)))
                .signWith(privateKey, Jwts.SIG.ES256)
                .compact();
        return "vapid t=" + token + ", k=" + publicKey;
    }
}
